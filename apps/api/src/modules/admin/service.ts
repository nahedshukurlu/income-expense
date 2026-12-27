import { createHmac } from 'node:crypto';
import {
  ADMIN_USERS_PAGE_SIZE,
  type AdminDeleteUserBody,
  type AdminLoginBody,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserList,
  type AdminUsersQuery,
} from '@expense/shared';
import type { Db } from '../../db.ts';
import type { Prisma } from '../../generated/prisma/client.ts';
import { ADMIN_SESSION_TTL_SECONDS } from '../../lib/auth-config.ts';
import { Errors } from '../../lib/errors.ts';
import { signAccessToken, verifyAccessToken } from '../../lib/jwt.ts';
import { verifyPassword } from '../../lib/password.ts';

export interface AdminCredentials {
  email: string;
  passwordHash: string;
}

const ADMIN_SUBJECT = 'admin';

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  timezone: true,
  createdAt: true,
  _count: { select: { transactions: true, monthlyItems: true } },
} satisfies Prisma.UserSelect;
type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

export class AdminService {
  /**
   * Admin tokens have a key of their own, so a user's access token is never valid here (or
   * the other way round). It depends on the credentials: changing them ends admin sessions.
   */
  private readonly secret: string;

  constructor(
    private readonly db: Db,
    private readonly credentials: AdminCredentials,
    accessSecret: string,
    private readonly now: () => Date,
  ) {
    this.secret = createHmac('sha256', accessSecret)
      .update(`admin:${credentials.email}:${credentials.passwordHash}`)
      .digest('base64url');
  }

  /** Returns a session token. Doesn't tell which of the two values was wrong. */
  async login(body: AdminLoginBody): Promise<string> {
    // The password is checked for any email, so the response time doesn't reveal the right one.
    const passwordOk = await verifyPassword(this.credentials.passwordHash, body.password);
    if (!passwordOk || body.email !== this.credentials.email) throw Errors.invalidCredentials();
    return signAccessToken(ADMIN_SUBJECT, this.secret, this.now(), ADMIN_SESSION_TTL_SECONDS);
  }

  assertSession(token: string | undefined): void {
    const result = token ? verifyAccessToken(token, this.secret, this.now()) : null;
    if (!result?.ok || result.userId !== ADMIN_SUBJECT) throw Errors.unauthorized();
  }

  async listUsers({ search, page }: AdminUsersQuery): Promise<AdminUserList> {
    const where = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' as const } },
            { name: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};
    const [total, users] = await Promise.all([
      this.db.user.count({ where }),
      this.db.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * ADMIN_USERS_PAGE_SIZE,
        take: ADMIN_USERS_PAGE_SIZE,
        select: USER_SELECT,
      }),
    ]);
    return { total, items: await this.withLastLogin(users) };
  }

  async userDetail(id: string): Promise<AdminUserDetail> {
    const user = await this.db.user.findUnique({
      where: { id },
      select: { ...USER_SELECT, currency: true },
    });
    if (!user) throw Errors.userNotFound();
    const [[summary], categoryCount, sessions, tokens, transactions, monthlyItems, months] =
      await Promise.all([
        this.withLastLogin([user]),
        this.db.category.count({ where: { userId: id } }),
        this.db.refreshToken.findMany({
          where: { userId: id, revokedAt: null, replacedAt: null, expiresAt: { gt: this.now() } },
          distinct: ['familyId'],
          select: { familyId: true },
        }),
        // Login time, and the last time a session was renewed (while the app is in use, every
        // 15 minutes or so): using the app counts as activity even if nothing is recorded.
        this.db.refreshToken.aggregate({
          where: { userId: id },
          _max: { createdAt: true, replacedAt: true },
        }),
        this.db.transaction.aggregate({ where: { userId: id }, _max: { updatedAt: true } }),
        this.db.monthlyItem.aggregate({ where: { userId: id }, _max: { updatedAt: true } }),
        this.db.$queryRaw<{ month: string; transactions: number; monthlyItems: number }[]>`
        SELECT to_char("createdAt" AT TIME ZONE ${user.timezone}, 'YYYY-MM') AS "month",
               (COUNT(*) FILTER (WHERE "isTransaction"))::int AS "transactions",
               (COUNT(*) FILTER (WHERE NOT "isTransaction"))::int AS "monthlyItems"
        FROM (
          SELECT "createdAt", true AS "isTransaction" FROM "Transaction" WHERE "userId" = ${id}
          UNION ALL
          SELECT "createdAt", false FROM "MonthlyItem" WHERE "userId" = ${id}
        ) records
        GROUP BY 1
        ORDER BY 1 DESC
        LIMIT 12`,
      ]);
    const activity = [
      tokens._max.createdAt,
      tokens._max.replacedAt,
      transactions._max.updatedAt,
      monthlyItems._max.updatedAt,
    ]
      .filter((d) => d !== null)
      .sort((a, b) => b.getTime() - a.getTime());
    return {
      ...summary!,
      currency: user.currency,
      categoryCount,
      activeSessions: sessions.length,
      lastActivityAt: activity[0]?.toISOString() ?? null,
      months,
    };
  }

  /**
   * Permanently deletes the user with everything they own (ON DELETE CASCADE), sessions
   * included. The email has to match the account, so a wrong id can't delete someone else.
   */
  async deleteUser(id: string, { email }: AdminDeleteUserBody): Promise<void> {
    const user = await this.db.user.findUnique({ where: { id }, select: { email: true } });
    if (!user) throw Errors.userNotFound();
    if (user.email !== email) throw Errors.validation({ email: 'E-poçt bu hesaba aid deyil' });
    const { count } = await this.db.user.deleteMany({ where: { id, email } });
    if (count === 0) throw Errors.userNotFound();
  }

  private async withLastLogin(users: UserRow[]): Promise<AdminUser[]> {
    // Every token carries the time of its login (see RefreshToken.createdAt).
    const logins = await this.db.refreshToken.groupBy({
      by: ['userId'],
      where: { userId: { in: users.map((u) => u.id) } },
      _max: { createdAt: true },
    });
    const lastLogin = new Map(logins.map((l) => [l.userId, l._max.createdAt]));
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      timezone: user.timezone,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: lastLogin.get(user.id)?.toISOString() ?? null,
      transactionCount: user._count.transactions,
      monthlyItemCount: user._count.monthlyItems,
    }));
  }
}

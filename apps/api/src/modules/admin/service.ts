import { createHmac } from 'node:crypto';
import {
  ADMIN_USERS_PAGE_SIZE,
  type AdminLoginBody,
  type AdminUserList,
  type AdminUsersQuery,
} from '@expense/shared';
import type { Db } from '../../db.ts';
import { ADMIN_SESSION_TTL_SECONDS } from '../../lib/auth-config.ts';
import { Errors } from '../../lib/errors.ts';
import { signAccessToken, verifyAccessToken } from '../../lib/jwt.ts';
import { verifyPassword } from '../../lib/password.ts';

export interface AdminCredentials {
  passwordHash: string;
  keywordHash: string;
}

const ADMIN_SUBJECT = 'admin';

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
      .update(`admin:${credentials.passwordHash}:${credentials.keywordHash}`)
      .digest('base64url');
  }

  /** Returns a session token. Doesn't tell which of the two values was wrong. */
  async login(body: AdminLoginBody): Promise<string> {
    const [passwordOk, keywordOk] = await Promise.all([
      verifyPassword(this.credentials.passwordHash, body.password),
      verifyPassword(this.credentials.keywordHash, body.keyword),
    ]);
    if (!passwordOk || !keywordOk) throw Errors.invalidAdminCredentials();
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
        select: {
          id: true,
          email: true,
          name: true,
          timezone: true,
          createdAt: true,
          _count: { select: { transactions: true, monthlyItems: true } },
        },
      }),
    ]);
    // Every token carries the time of its login (see RefreshToken.createdAt).
    const logins = await this.db.refreshToken.groupBy({
      by: ['userId'],
      where: { userId: { in: users.map((u) => u.id) } },
      _max: { createdAt: true },
    });
    const lastLogin = new Map(logins.map((l) => [l.userId, l._max.createdAt]));
    return {
      total,
      items: users.map(({ _count, createdAt, ...user }) => ({
        ...user,
        createdAt: createdAt.toISOString(),
        lastLoginAt: lastLogin.get(user.id)?.toISOString() ?? null,
        transactionCount: _count.transactions,
        monthlyItemCount: _count.monthlyItems,
      })),
    };
  }
}

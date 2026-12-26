import { randomUUID } from 'node:crypto';
import type { DeleteMeBody, LoginBody, RegisterBody, UpdateMeBody, User } from '@expense/shared';
import type { Db } from '../../db.ts';
import { Prisma, type User as UserRow } from '../../generated/prisma/client.ts';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_GRACE_MS,
  REFRESH_SLIDING_MS,
  SESSION_MAX_MS,
} from '../../lib/auth-config.ts';
import type { IssuedTokens } from '../../lib/cookies.ts';
import { Errors } from '../../lib/errors.ts';
import { signAccessToken } from '../../lib/jwt.ts';
import { hashPassword, verifyPassword } from '../../lib/password.ts';
import { generateRefreshToken, hashToken } from '../../lib/tokens.ts';
import { defaultCategoryData } from '../categories/defaults.ts';

export interface AuthResult {
  user: User;
  tokens: IssuedTokens;
}

interface Family {
  familyId: string;
  /** First login of the family. */
  createdAt: Date;
}

export function toUserDto(user: UserRow): User {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    currency: user.currency,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
  };
}

let dummyHash: Promise<string> | undefined;

export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly accessSecret: string,
    private readonly now: () => Date,
  ) {}

  async register(body: RegisterBody): Promise<AuthResult> {
    const passwordHash = await hashPassword(body.password);
    try {
      const user = await this.db.user.create({
        data: {
          email: body.email,
          name: body.name,
          passwordHash,
          categories: { createMany: { data: defaultCategoryData() } },
        },
      });
      return { user: toUserDto(user), tokens: await this.issueTokens(user.id) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.emailTaken();
      }
      throw err;
    }
  }

  async login(body: LoginBody): Promise<AuthResult> {
    const user = await this.db.user.findUnique({ where: { email: body.email } });
    if (!user) {
      // Spend the same time as a real check so response timing doesn't reveal which emails exist.
      dummyHash ??= hashPassword('timing-equaliser-password');
      await verifyPassword(await dummyHash, body.password);
      throw Errors.invalidCredentials();
    }
    if (!(await verifyPassword(user.passwordHash, body.password)))
      throw Errors.invalidCredentials();

    // Housekeeping: drop this user's long-expired tokens.
    await this.db.refreshToken.deleteMany({
      where: {
        userId: user.id,
        expiresAt: { lt: new Date(this.now().getTime() - 24 * 3600 * 1000) },
      },
    });
    return { user: toUserDto(user), tokens: await this.issueTokens(user.id) };
  }

  /**
   * Rotates a refresh token.
   *  - Active token → marked replaced, a new token of the same family is issued.
   *  - Token replaced less than 20 s ago → accepted once more (parallel requests), then revoked.
   *  - Token replaced more than 20 s ago → treated as theft: every token of the user is revoked.
   *  - Sliding (30 d) or absolute (90 d from first login) expiry → session ends.
   */
  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (!rawToken) throw Errors.refreshInvalid();
    const tokenHash = hashToken(rawToken);
    let token = await this.db.refreshToken.findUnique({ where: { tokenHash } });
    if (!token) throw Errors.refreshInvalid();

    const now = this.now();
    const family: Family = { familyId: token.familyId, createdAt: token.createdAt };
    const familyDeadline = token.createdAt.getTime() + SESSION_MAX_MS;

    if (token.revokedAt === null && token.replacedAt === null) {
      if (token.expiresAt.getTime() <= now.getTime() || familyDeadline <= now.getTime()) {
        await this.revokeFamily(token.familyId, now);
        throw Errors.sessionExpired();
      }
      // Compare-and-set so two concurrent refreshes can't both rotate the same token.
      const { count } = await this.db.refreshToken.updateMany({
        where: { id: token.id, revokedAt: null, replacedAt: null },
        data: { replacedAt: now },
      });
      if (count === 1) return this.resultFor(token.userId, family);
      // Lost the race to a parallel request: re-read and continue with the grace rules.
      token = await this.db.refreshToken.findUnique({ where: { tokenHash } });
      if (!token) throw Errors.refreshInvalid();
    }

    if (token.replacedAt !== null) {
      const withinGrace = now.getTime() - token.replacedAt.getTime() <= REFRESH_GRACE_MS;
      if (withinGrace) {
        if (familyDeadline <= now.getTime()) throw Errors.sessionExpired();
        if (token.revokedAt === null) {
          const { count } = await this.db.refreshToken.updateMany({
            where: { id: token.id, revokedAt: null },
            data: { revokedAt: now },
          });
          if (count === 1) return this.resultFor(token.userId, family);
        }
        // Grace already used: reject this request, but it's not evidence of theft.
        throw Errors.refreshInvalid();
      }
      // A rotated token came back after the grace period → likely stolen. Revoke everything.
      await this.db.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      throw Errors.refreshReused();
    }

    // Revoked by logout or expiry.
    throw Errors.refreshInvalid();
  }

  /**
   * Revokes the whole login session (token family) the given refresh token belongs to.
   * Returns the session owner's id, if the token was known.
   */
  async logout(rawToken: string | undefined): Promise<string | undefined> {
    if (!rawToken) return;
    const token = await this.db.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (token) await this.revokeFamily(token.familyId, this.now());
    return token?.userId;
  }

  async getMe(userId: string): Promise<User> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw Errors.unauthorized();
    return toUserDto(user);
  }

  async updateMe(userId: string, body: UpdateMeBody): Promise<User> {
    try {
      const user = await this.db.user.update({
        where: { id: userId },
        data: { name: body.name, timezone: body.timezone },
      });
      return toUserDto(user);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        throw Errors.unauthorized();
      }
      throw err;
    }
  }

  /**
   * Permanently deletes the account after checking the current password. One database
   * transaction: revoke every refresh token, then delete the user — categories,
   * transactions and tokens go with it (ON DELETE CASCADE). Not a deactivation.
   */
  async deleteAccount(userId: string, body: DeleteMeBody): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user) throw Errors.unauthorized();
    if (!(await verifyPassword(user.passwordHash, body.password))) throw Errors.invalidPassword();

    const now = this.now();
    await this.db.$transaction([
      this.db.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.db.user.delete({ where: { id: userId } }),
    ]);
  }

  private async resultFor(userId: string, family: Family): Promise<AuthResult> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw Errors.refreshInvalid();
    return { user: toUserDto(user), tokens: await this.issueTokens(userId, family) };
  }

  private async issueTokens(userId: string, family?: Family): Promise<IssuedTokens> {
    const now = this.now();
    const familyId = family?.familyId ?? randomUUID();
    const familyCreatedAt = family?.createdAt ?? now;
    const refreshExpiresAt = new Date(
      Math.min(now.getTime() + REFRESH_SLIDING_MS, familyCreatedAt.getTime() + SESSION_MAX_MS),
    );
    const refreshToken = generateRefreshToken();
    await this.db.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        familyId,
        createdAt: familyCreatedAt,
        expiresAt: refreshExpiresAt,
      },
    });
    return {
      accessToken: signAccessToken(userId, this.accessSecret, now, ACCESS_TOKEN_TTL_SECONDS),
      refreshToken,
      refreshExpiresAt,
    };
  }

  private async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}

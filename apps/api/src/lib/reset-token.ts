import { createHmac, timingSafeEqual } from 'node:crypto';
import { RESET_TOKEN_TTL_MS } from './auth-config.ts';

// Password reset tokens are signed, not stored: "<userId>.<expiry>.<signature>". The current
// password hash is part of the signed data, so changing the password (with this link or
// another one) invalidates every link issued before. That makes each link single-use.

function sign(userId: string, expiresAt: string, passwordHash: string, secret: string): Buffer {
  return createHmac('sha256', secret)
    .update(`password-reset:${userId}:${expiresAt}:${passwordHash}`)
    .digest();
}

interface ResetUser {
  id: string;
  passwordHash: string;
}

export function createResetToken(user: ResetUser, secret: string, now: Date): string {
  const expiresAt = String(now.getTime() + RESET_TOKEN_TTL_MS);
  const signature = sign(user.id, expiresAt, user.passwordHash, secret).toString('base64url');
  return `${user.id}.${expiresAt}.${signature}`;
}

/** Whose token it claims to be. Not verified: load that user, then call `verifyResetToken`. */
export const resetTokenUserId = (token: string): string => token.split('.')[0] ?? '';

export function verifyResetToken(
  token: string,
  user: ResetUser,
  secret: string,
  now: Date,
): boolean {
  const [userId, expiresAt, signature, ...rest] = token.split('.');
  if (userId !== user.id || !expiresAt || !signature || rest.length > 0) return false;
  const expected = sign(user.id, expiresAt, user.passwordHash, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
  return Number(expiresAt) > now.getTime();
}

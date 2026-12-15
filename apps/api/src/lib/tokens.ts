import { createHash, randomBytes } from 'node:crypto';

/** 256-bit random opaque refresh token (base64url). */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Refresh tokens are stored only as SHA-256 hashes. */
export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

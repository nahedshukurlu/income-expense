import { describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from './jwt.ts';

const SECRET = 'a'.repeat(40);
const now = new Date('2026-12-10T08:00:00Z');

describe('access token JWT', () => {
  it('round-trips a valid token', () => {
    const token = signAccessToken('user_1', SECRET, now, 900);
    expect(verifyAccessToken(token, SECRET, now)).toEqual({ ok: true, userId: 'user_1' });
  });

  it('expires after its TTL', () => {
    const token = signAccessToken('user_1', SECRET, now, 900);
    expect(verifyAccessToken(token, SECRET, new Date(now.getTime() + 899_000)).ok).toBe(true);
    expect(verifyAccessToken(token, SECRET, new Date(now.getTime() + 900_000))).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('rejects a wrong secret, tampered payload and alg=none', () => {
    const token = signAccessToken('user_1', SECRET, now, 900);
    expect(verifyAccessToken(token, 'b'.repeat(40), now)).toEqual({ ok: false, reason: 'invalid' });

    const [h, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', iat: 0, exp: 9e9 })).toString(
      'base64url',
    );
    expect(verifyAccessToken(`${h}.${forged}.${s}`, SECRET, now).ok).toBe(false);

    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verifyAccessToken(`${none}.${forged}.`, SECRET, now).ok).toBe(false);
    expect(verifyAccessToken('garbage', SECRET, now).ok).toBe(false);
  });
});

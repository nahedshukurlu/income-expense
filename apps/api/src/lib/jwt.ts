import { createHmac, timingSafeEqual } from 'node:crypto';

// Minimal HS256 JWT for short-lived access tokens. Only HS256 is accepted on verify,
// so "alg: none" / algorithm-confusion attacks are not possible.

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

interface AccessPayload {
  sub: string;
  iat: number;
  exp: number;
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signAccessToken(
  userId: string,
  secret: string,
  now: Date,
  ttlSeconds: number,
): string {
  const iat = Math.floor(now.getTime() / 1000);
  const payload: AccessPayload = { sub: userId, iat, exp: iat + ttlSeconds };
  const body = `${HEADER}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  return `${body}.${sign(body, secret)}`;
}

export type VerifyResult =
  { ok: true; userId: string } | { ok: false; reason: 'invalid' | 'expired' };

export function verifyAccessToken(token: string, secret: string, now: Date): VerifyResult {
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'invalid' };
  const [header, payloadB64, signature] = parts as [string, string, string];
  if (header !== HEADER) return { ok: false, reason: 'invalid' };

  const expected = Buffer.from(sign(`${header}.${payloadB64}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, reason: 'invalid' };
  }

  let payload: Partial<AccessPayload>;
  try {
    payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<AccessPayload>;
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
    return { ok: false, reason: 'invalid' };
  }
  if (payload.exp * 1000 <= now.getTime()) return { ok: false, reason: 'expired' };
  return { ok: true, userId: payload.sub };
}

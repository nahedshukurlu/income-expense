import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Agent,
  DAY,
  MINUTE,
  SECOND,
  START_TIME,
  createTestApp,
  registerUser,
  resetDb,
  testDb,
} from '../helpers.ts';

const { app, clock } = createTestApp();

beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME);
});
afterAll(async () => {
  await app.close();
});

const REFRESH = '/api/v1/auth/refresh';

describe('register', () => {
  it('creates the user with default categories and sets httpOnly cookies', async () => {
    const agent = new Agent(app);
    const res = await agent.post('/api/v1/auth/register', {
      email: '  Nigar@Example.com ',
      password: 'Sirr-parol-123',
      name: 'Nigar',
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user).toMatchObject({
      email: 'nigar@example.com',
      name: 'Nigar',
      currency: 'AZN',
      timezone: 'Asia/Baku',
    });
    expect(body.user.passwordHash).toBeUndefined();

    const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const access = setCookie.find((c) => c.startsWith('access_token='));
    const refresh = setCookie.find((c) => c.startsWith('refresh_token='));
    expect(access).toMatch(/HttpOnly/);
    expect(access).toMatch(/SameSite=Lax/);
    expect(access).toMatch(/Path=\/api\/v1;/);
    expect(access).not.toMatch(/Secure/); // not production
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/);

    const categories = await agent.get('/api/v1/categories');
    const items: { name: string; type: string; isEssential: boolean; sortOrder: number }[] =
      categories.json().items;
    const names = (type: string) => items.filter((c) => c.type === type).map((c) => c.name);
    expect(names('EXPENSE')).toEqual([
      'Ərzaq',
      'Kafe və restoran',
      'Nəqliyyat',
      'Kommunal',
      'Mənzil',
      'İpoteka və kredit',
      'Sağlamlıq',
      'Geyim',
      'Əyləncə',
      'Təhsil',
      'Hədiyyə',
      'Abunəliklər',
      'Digər',
    ]);
    expect(names('INCOME')).toEqual([
      'Maaş',
      'Freelance',
      'Bonus',
      'Hədiyyə',
      'Faiz və investisiya',
      'Digər gəlir',
    ]);
    expect(items.filter((c) => c.isEssential).map((c) => c.name)).toEqual([
      'Kommunal',
      'Mənzil',
      'İpoteka və kredit',
    ]);
    // Each type is ordered from 0.
    expect(items.find((c) => c.name === 'Maaş')?.sortOrder).toBe(0);

    const stored = await testDb().user.findUniqueOrThrow({ where: { email: 'nigar@example.com' } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('rejects a duplicate email (case-insensitive)', async () => {
    const { email } = await registerUser(app);
    const res = await new Agent(app).post('/api/v1/auth/register', {
      email: email.toUpperCase(),
      password: 'Basqa-parol-123',
      name: 'X',
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('validates input with an Azerbaijani error message', async () => {
    const res = await new Agent(app).post('/api/v1/auth/register', {
      email: 'bad',
      password: '123',
      name: '',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Daxil edilən məlumatlar düzgün deyil.',
    });
    expect(Object.keys(res.json().error.fields)).toEqual(
      expect.arrayContaining(['email', 'password', 'name']),
    );
  });
});

describe('login, me, logout', () => {
  it('logs in with correct credentials only', async () => {
    const { email, password } = await registerUser(app);

    const wrong = await new Agent(app).post('/api/v1/auth/login', {
      email,
      password: 'yanlis-parol',
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');

    const unknown = await new Agent(app).post('/api/v1/auth/login', {
      email: 'yox@example.com',
      password,
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error.code).toBe('INVALID_CREDENTIALS');

    const agent = new Agent(app);
    const ok = await agent.post('/api/v1/auth/login', { email, password });
    expect(ok.statusCode).toBe(200);
    const me = await agent.get('/api/v1/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json().email).toBe(email);
  });

  it('requires a valid access token for /me', async () => {
    const res = await new Agent(app).get('/api/v1/auth/me');
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHORIZED');
  });

  it('updates name and timezone, rejecting unknown timezones', async () => {
    const { agent } = await registerUser(app);
    const ok = await agent.patch('/api/v1/auth/me', {
      name: 'Yeni Ad',
      timezone: 'Europe/Istanbul',
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ name: 'Yeni Ad', timezone: 'Europe/Istanbul' });

    const bad = await agent.patch('/api/v1/auth/me', { timezone: 'Mars/Olympus' });
    expect(bad.statusCode).toBe(400);
  });

  it('logout revokes the session so the refresh token stops working', async () => {
    const { agent } = await registerUser(app);
    const refreshToken = agent.cookies.refresh_token;
    const out = await agent.post('/api/v1/auth/logout');
    expect(out.statusCode).toBe(200);
    expect(agent.cookies.refresh_token).toBeUndefined();

    const res = await agent.request({
      method: 'POST',
      url: REFRESH,
      cookies: { refresh_token: refreshToken! },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('access token expiry and refresh rotation', () => {
  it('access token expires after 15 minutes; refresh issues a new pair', async () => {
    const { agent } = await registerUser(app);
    clock.advance(16 * MINUTE);
    const expired = await agent.get('/api/v1/auth/me');
    expect(expired.statusCode).toBe(401);
    expect(expired.json().error.code).toBe('TOKEN_EXPIRED');

    const oldRefresh = agent.cookies.refresh_token;
    const refreshed = await agent.post(REFRESH);
    expect(refreshed.statusCode).toBe(200);
    expect(agent.cookies.refresh_token).toBeDefined();
    expect(agent.cookies.refresh_token).not.toBe(oldRefresh);
    expect((await agent.get('/api/v1/auth/me')).statusCode).toBe(200);
  });

  it('marks the old token as replaced and keeps the family', async () => {
    const { agent, userId } = await registerUser(app);
    await agent.post(REFRESH);
    expect(await testDb().refreshToken.count({ where: { userId } })).toBe(2);
    const oldT = await testDb().refreshToken.findFirst({
      where: { userId, replacedAt: { not: null } },
    });
    const newT = await testDb().refreshToken.findFirst({ where: { userId, replacedAt: null } });
    expect(oldT!.replacedAt).not.toBeNull();
    expect(newT!.replacedAt).toBeNull();
    expect(newT!.revokedAt).toBeNull();
    expect(newT!.familyId).toBe(oldT!.familyId);
    expect(newT!.createdAt.getTime()).toBe(oldT!.createdAt.getTime()); // first login of the family
    expect(oldT!.tokenHash).not.toContain(agent.cookies.refresh_token!); // stored hashed
  });

  it('accepts a just-rotated token exactly once within the 20 s grace period', async () => {
    const { agent, userId } = await registerUser(app);
    const original = agent.cookies.refresh_token!;

    expect((await agent.post(REFRESH)).statusCode).toBe(200); // rotation
    const latest = agent.cookies.refresh_token!;

    clock.advance(5 * SECOND);
    // A parallel request that still carried the old cookie:
    const parallel = await new Agent(app).request({
      method: 'POST',
      url: REFRESH,
      cookies: { refresh_token: original },
    });
    expect(parallel.statusCode).toBe(200);

    // A second use inside the window is rejected, but it is not treated as theft…
    const again = await new Agent(app).request({
      method: 'POST',
      url: REFRESH,
      cookies: { refresh_token: original },
    });
    expect(again.statusCode).toBe(401);
    expect(again.json().error.code).toBe('REFRESH_INVALID');

    // …so the user's current session keeps working.
    const stillOk = await new Agent(app).request({
      method: 'POST',
      url: REFRESH,
      cookies: { refresh_token: latest },
    });
    expect(stillOk.statusCode).toBe(200);
    const active = await testDb().refreshToken.count({
      where: { userId, revokedAt: null, replacedAt: null },
    });
    expect(active).toBeGreaterThan(0);
  });

  it('detects reuse after the grace period and revokes every token of the user', async () => {
    const { agent, userId, email, password } = await registerUser(app);
    // A second device/session of the same user:
    const other = new Agent(app);
    await other.post('/api/v1/auth/login', { email, password });

    const original = agent.cookies.refresh_token!;
    await agent.post(REFRESH);
    clock.advance(21 * SECOND);

    const attacker = await new Agent(app).request({
      method: 'POST',
      url: REFRESH,
      cookies: { refresh_token: original },
    });
    expect(attacker.statusCode).toBe(401);
    expect(attacker.json().error.code).toBe('REFRESH_REUSED');

    expect((await agent.post(REFRESH)).statusCode).toBe(401);
    expect((await other.post(REFRESH)).statusCode).toBe(401);
    const active = await testDb().refreshToken.count({
      where: { userId, revokedAt: null, replacedAt: null },
    });
    expect(active).toBe(0);
  });

  it('handles concurrent refreshes with the same cookie without logging out', async () => {
    const { agent } = await registerUser(app);
    const token = agent.cookies.refresh_token!;
    const results = await Promise.all(
      [0, 1].map(() =>
        new Agent(app).request({ method: 'POST', url: REFRESH, cookies: { refresh_token: token } }),
      ),
    );
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
  });
});

describe('session lifetime', () => {
  it('slides: a refresh within 30 days extends the session', async () => {
    const { agent } = await registerUser(app);
    clock.advance(29 * DAY);
    expect((await agent.post(REFRESH)).statusCode).toBe(200);
    clock.advance(29 * DAY);
    expect((await agent.post(REFRESH)).statusCode).toBe(200);
  });

  it('expires after 30 days without a refresh', async () => {
    const { agent } = await registerUser(app);
    clock.advance(31 * DAY);
    const res = await agent.post(REFRESH);
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('SESSION_EXPIRED');
  });

  it('never lasts longer than 90 days from the first login, even with regular refreshes', async () => {
    const { agent, userId } = await registerUser(app);
    const loginTime = clock.now();
    for (let day = 29; day <= 87; day += 29) {
      clock.advance(29 * DAY);
      expect((await agent.post(REFRESH)).statusCode).toBe(200);
    }
    // The newest token's expiry is capped at login + 90 days, not +30 days from now.
    const newest = await testDb().refreshToken.findFirstOrThrow({
      where: { userId, replacedAt: null, revokedAt: null },
    });
    expect(newest.expiresAt.getTime()).toBe(loginTime.getTime() + 90 * DAY);

    clock.advance(4 * DAY); // day 91
    const res = await agent.post(REFRESH);
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('SESSION_EXPIRED');
  });
});

describe('rate limiting', () => {
  it('limits login attempts per real client IP from X-Forwarded-For', async () => {
    const limited = createTestApp({ authRateLimit: 3 });
    const attempt = (ip: string) =>
      limited.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-forwarded-for': ip },
        payload: { email: 'nobody@example.com', password: 'whatever-123' },
      });
    for (let i = 0; i < 3; i++) expect((await attempt('203.0.113.7')).statusCode).toBe(401);
    const blocked = await attempt('203.0.113.7');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
    expect((await attempt('198.51.100.20')).statusCode).toBe(401); // another client is unaffected
    await limited.app.close();
  });
});

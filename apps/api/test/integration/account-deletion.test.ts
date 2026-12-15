import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Agent,
  START_TIME,
  categoriesByName,
  createMonthlyItem,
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

/**
 * A user with an expense, monthly items (income with an amount change and a skipped month,
 * a fixed expense), a custom category and two sessions (refresh tokens).
 */
async function userWithData() {
  const user = await registerUser(app);
  const cats = await categoriesByName(user.agent);
  const post = (body: object) => user.agent.post('/api/v1/transactions', body);
  expect(
    (await post({ amountMinor: 1500, categoryId: cats['EXPENSE:Ərzaq']!.id, date: '2026-12-09' }))
      .statusCode,
  ).toBe(201);
  const salary = await createMonthlyItem(user.agent, {
    type: 'INCOME',
    categoryId: cats['INCOME:Maaş']!.id,
    title: 'Maaş',
    amountMinor: 340000,
    startMonth: '2026-10',
  });
  await user.agent.post(`/api/v1/monthly-items/${salary.id}/amount`, {
    amountMinor: 360000,
    month: '2026-12',
    scope: 'from_this_month',
  });
  await user.agent.post(`/api/v1/monthly-items/${salary.id}/skip`, { month: '2026-11' });
  await createMonthlyItem(user.agent, {
    type: 'EXPENSE',
    categoryId: cats['EXPENSE:İpoteka və kredit']!.id,
    title: 'İpoteka',
    amountMinor: 115000,
    startMonth: '2026-10',
  });
  await user.agent.post('/api/v1/categories', { name: 'İdman', avatar: '⚽', color: '#22C55E' });
  // A second login → a second refresh-token family.
  const second = new Agent(app);
  await second.post('/api/v1/auth/login', { email: user.email, password: user.password });
  return { ...user, second };
}

async function rowsOf(userId: string) {
  const db = testDb();
  const item = { item: { userId } };
  const [users, categories, transactions, monthlyItems, amounts, overrides, tokens] =
    await Promise.all([
      db.user.count({ where: { id: userId } }),
      db.category.count({ where: { userId } }),
      db.transaction.count({ where: { userId } }),
      db.monthlyItem.count({ where: { userId } }),
      db.monthlyItemAmount.count({ where: item }),
      db.monthlyItemOverride.count({ where: item }),
      db.refreshToken.count({ where: { userId } }),
    ]);
  return { users, categories, transactions, monthlyItems, amounts, overrides, tokens };
}

describe('DELETE /auth/me (account deletion)', () => {
  it('rejects a wrong password and keeps everything', async () => {
    const { agent, userId } = await userWithData();
    const before = await rowsOf(userId);

    const res = await agent.delete('/api/v1/auth/me', { password: 'yanlış-şifrə' });
    expect(res.statusCode).toBe(400); // not 401: the session itself is fine
    expect(res.json().error).toMatchObject({
      code: 'INVALID_PASSWORD',
      message: 'Şifrə yanlışdır. Yenidən yoxlayın.',
    });
    expect(await rowsOf(userId)).toEqual(before);
    expect((await agent.get('/api/v1/auth/me')).statusCode).toBe(200);
  });

  it('requires the password field and a session', async () => {
    const { agent } = await userWithData();
    expect((await agent.delete('/api/v1/auth/me', {})).statusCode).toBe(400);
    expect((await agent.delete('/api/v1/auth/me', { password: '' })).statusCode).toBe(400);
    const anonymous = new Agent(app);
    expect((await anonymous.delete('/api/v1/auth/me', { password: 'x' })).statusCode).toBe(401);
  });

  it('with the correct password deletes the user and all related rows', async () => {
    const { agent, userId, password } = await userWithData();
    const before = await rowsOf(userId);
    expect(before).toMatchObject({
      users: 1,
      categories: 20,
      transactions: 1,
      monthlyItems: 2,
      amounts: 3,
      overrides: 1,
      tokens: 2,
    });

    const res = await agent.delete('/api/v1/auth/me', { password });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    expect(await rowsOf(userId)).toEqual({
      users: 0,
      categories: 0,
      transactions: 0,
      monthlyItems: 0,
      amounts: 0,
      overrides: 0,
      tokens: 0,
    });
  });

  it('clears the auth cookies, ends every session and the user cannot log in again', async () => {
    const { agent, second, email, password } = await userWithData();
    const res = await agent.delete('/api/v1/auth/me', { password });
    const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(setCookie.find((c) => c.startsWith('access_token='))).toMatch(/Max-Age=0|Expires=/);
    expect(setCookie.find((c) => c.startsWith('refresh_token='))).toMatch(/Max-Age=0|Expires=/);
    expect(agent.cookies).toEqual({});

    // The other device's refresh token no longer works.
    expect((await second.post('/api/v1/auth/refresh')).statusCode).toBe(401);

    const login = await new Agent(app).post('/api/v1/auth/login', { email, password });
    expect(login.statusCode).toBe(401);
    expect(login.json().error.code).toBe('INVALID_CREDENTIALS');

    // The e-mail address is free again.
    const again = await new Agent(app).post('/api/v1/auth/register', {
      email,
      password,
      name: 'Yeni',
    });
    expect(again.statusCode).toBe(201);
  });

  it('user A cannot delete user B (not even with B’s password)', async () => {
    const a = await userWithData();
    const b = await userWithData();
    const bBefore = await rowsOf(b.userId);

    // The route only ever deletes the signed-in user, and checks *their* password.
    const res = await a.agent.delete('/api/v1/auth/me', { password: 'B-nin şifrəsi' });
    expect(res.statusCode).toBe(400);
    const withBPassword = await a.agent.delete('/api/v1/auth/me', { password: b.password });
    // registerUser gives both users the same password, so this deletes A — never B.
    expect(withBPassword.statusCode).toBe(204);
    expect((await rowsOf(a.userId)).users).toBe(0);
    expect(await rowsOf(b.userId)).toEqual(bBefore);
    expect((await b.agent.get('/api/v1/auth/me')).statusCode).toBe(200);
  });

  it('is rate limited per client IP', async () => {
    const limited = createTestApp({ authRateLimit: 3 });
    try {
      const { agent } = await registerUser(limited.app);
      const attempt = () =>
        agent.request({
          method: 'DELETE',
          url: '/api/v1/auth/me',
          payload: { password: 'yanlış' },
          headers: { 'x-forwarded-for': '203.0.113.9' },
        });
      for (let i = 0; i < 3; i++) expect((await attempt()).statusCode).toBe(400);
      const blocked = await attempt();
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json().error.code).toBe('RATE_LIMITED');
    } finally {
      await limited.app.close();
    }
  });
});

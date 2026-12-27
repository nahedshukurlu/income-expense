import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminUserList } from '@expense/shared';
import { hashPassword } from '../../src/lib/password.ts';
import {
  Agent,
  MINUTE,
  START_TIME,
  TestClock,
  createTestApp,
  firstCategoryId,
  insertTransaction,
  registerUser,
  resetDb,
} from '../helpers.ts';

const CREDENTIALS = { password: 'admin-password', keyword: 'admin-keyword' };
const clock = new TestClock();
let app: ReturnType<typeof createTestApp>['app'];
let adminEnv: { ADMIN_PASSWORD_HASH: string; ADMIN_KEYWORD_HASH: string };

beforeAll(async () => {
  adminEnv = {
    ADMIN_PASSWORD_HASH: await hashPassword(CREDENTIALS.password),
    ADMIN_KEYWORD_HASH: await hashPassword(CREDENTIALS.keyword),
  };
  app = createTestApp({ clock, env: adminEnv }).app;
});
beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME);
});
afterAll(async () => {
  await app.close();
});

async function adminAgent() {
  const agent = new Agent(app);
  expect((await agent.post('/api/v1/admin/login', CREDENTIALS)).statusCode).toBe(200);
  return agent;
}

describe('admin login', () => {
  it('needs both the password and the keyword', async () => {
    const agent = new Agent(app);
    for (const body of [
      { ...CREDENTIALS, password: 'wrong' },
      { ...CREDENTIALS, keyword: 'wrong' },
    ]) {
      const res = await agent.post('/api/v1/admin/login', body);
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('INVALID_CREDENTIALS');
    }
    expect(agent.cookies).toEqual({});
  });

  it('sets a strict httpOnly cookie, and logout clears it', async () => {
    const agent = new Agent(app);
    const res = await agent.post('/api/v1/admin/login', CREDENTIALS);
    expect(res.cookies[0]).toMatchObject({
      name: 'admin_token',
      httpOnly: true,
      sameSite: 'Strict',
      path: '/api/v1/admin',
    });
    await agent.post('/api/v1/admin/logout');
    expect((await agent.get('/api/v1/admin/users')).statusCode).toBe(401);
  });

  it('limits login attempts per IP', async () => {
    const limited = createTestApp({ clock, env: adminEnv, authRateLimit: 4 }).app;
    const agent = new Agent(limited);
    const statuses = [];
    for (let i = 0; i < 3; i++)
      statuses.push(
        (await agent.post('/api/v1/admin/login', { password: 'x', keyword: 'x' })).statusCode,
      );
    expect(statuses).toEqual([401, 401, 429]);
    await limited.close();
  });

  it('does not exist when the credentials are not configured', async () => {
    const plain = createTestApp({ clock }).app;
    const agent = new Agent(plain);
    expect((await agent.post('/api/v1/admin/login', CREDENTIALS)).statusCode).toBe(404);
    expect((await agent.get('/api/v1/admin/users')).statusCode).toBe(404);
    await plain.close();
  });
});

describe('GET /admin/users', () => {
  it('rejects visitors, ordinary users and expired admin sessions', async () => {
    expect((await new Agent(app).get('/api/v1/admin/users')).statusCode).toBe(401);

    const { agent } = await registerUser(app);
    expect((await agent.get('/api/v1/admin/users')).statusCode).toBe(401);
    agent.cookies.admin_token = agent.cookies.access_token!;
    expect((await agent.get('/api/v1/admin/users')).statusCode).toBe(401);

    const admin = await adminAgent();
    // An admin session is not a user session either.
    const asUser = new Agent(app);
    asUser.cookies.access_token = admin.cookies.admin_token!;
    expect((await asUser.get('/api/v1/auth/me')).statusCode).toBe(401);

    clock.advance(61 * MINUTE);
    expect((await admin.get('/api/v1/admin/users')).statusCode).toBe(401);
  });

  it('lists every user, newest first, without financial data or password hashes', async () => {
    const first = await registerUser(app, 'Aysel');
    await insertTransaction(
      first.userId,
      await firstCategoryId(first.agent),
      98765,
      START_TIME,
      'gizli',
    );
    const second = await registerUser(app, 'Murad');
    const res = await (await adminAgent()).get('/api/v1/admin/users');
    const body = res.json<AdminUserList>();
    expect(body.total).toBe(2);
    expect(body.items.map((u) => u.email)).toEqual([second.email, first.email]);
    expect(body.items[1]).toEqual({
      id: first.userId,
      email: first.email,
      name: 'Aysel',
      timezone: 'Asia/Baku',
      createdAt: expect.any(String),
      lastLoginAt: START_TIME.toISOString(),
      transactionCount: 1,
      monthlyItemCount: 0,
    });
    expect(res.body).not.toMatch(/98765|gizli|argon2/);
  });

  it('searches by name and email, and pages', async () => {
    const aysel = await registerUser(app, 'Aysel');
    await registerUser(app, 'Murad');
    const admin = await adminAgent();
    const search = async (q: string) =>
      (await admin.get(`/api/v1/admin/users?${q}`)).json<AdminUserList>();
    expect((await search('search=aYs')).items.map((u) => u.id)).toEqual([aysel.userId]);
    expect((await search(`search=${encodeURIComponent(aysel.email)}`)).total).toBe(1);
    expect(await search('page=2')).toEqual({ items: [], total: 2 });
  });
});

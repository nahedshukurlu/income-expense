import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mail } from '../../src/lib/mailer.ts';
import {
  Agent,
  MINUTE,
  START_TIME,
  createTestApp,
  registerUser,
  resetDb,
  testDb,
} from '../helpers.ts';

const FORGOT = '/api/v1/auth/forgot-password';
const RESET = '/api/v1/auth/reset-password';
const NEW_PASSWORD = 'Yeni-parol-456';

const sendMail = vi.fn<(mail: Mail) => Promise<void>>();
const { app, clock } = createTestApp({ sendMail });

beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME);
  sendMail.mockReset().mockResolvedValue(undefined);
});
afterAll(async () => {
  await app.close();
});

async function requestToken(email: string, body: object = {}) {
  const res = await new Agent(app).post(FORGOT, { email, ...body });
  expect(res.statusCode).toBe(200);
  const link = sendMail.mock.lastCall![0].text.match(/https?:\S+/)![0];
  expect(link).toMatch(/^http:\/\/localhost:3000\/reset-password#token=/);
  return link.split('#token=')[1]!;
}
const reset = (token: string, password = NEW_PASSWORD) =>
  new Agent(app).post(RESET, { token, password });
const login = (email: string, password: string) =>
  new Agent(app).post('/api/v1/auth/login', { email, password });

describe('forgot password', () => {
  it('emails a link in the requested language', async () => {
    const { email } = await registerUser(app);
    await requestToken(email.toUpperCase(), { locale: 'en' });
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.lastCall![0]).toMatchObject({
      to: email,
      subject: 'Reset your password',
    });
  });

  it('answers the same for an unknown email, without sending anything', async () => {
    const { email } = await registerUser(app);
    const known = await new Agent(app).post(FORGOT, { email });
    const unknown = await new Agent(app).post(FORGOT, { email: 'nobody@example.com' });
    expect(unknown.statusCode).toBe(known.statusCode);
    expect(unknown.body).toBe(known.body);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it('sends one email per user in 5 minutes, unless sending failed', async () => {
    const { email } = await registerUser(app);
    sendMail.mockRejectedValueOnce(new Error('down'));
    const agent = new Agent(app);
    expect((await agent.post(FORGOT, { email })).statusCode).toBe(200);
    await agent.post(FORGOT, { email });
    await agent.post(FORGOT, { email });
    expect(sendMail).toHaveBeenCalledTimes(2);
    clock.advance(5 * MINUTE);
    await agent.post(FORGOT, { email });
    expect(sendMail).toHaveBeenCalledTimes(3);
  });

  it('is unavailable when email is not configured', async () => {
    const { app: plain } = createTestApp();
    const res = await new Agent(plain).post(FORGOT, { email: 'a@example.com' });
    expect(res.statusCode).toBe(503);
    await plain.close();
  });
});

describe('reset password', () => {
  it('sets the new password, ends every session and works only once', async () => {
    const { agent, email, password, userId } = await registerUser(app);
    const token = await requestToken(email);
    expect((await reset(token)).statusCode).toBe(200);

    expect((await login(email, password)).statusCode).toBe(401);
    expect((await login(email, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await agent.post('/api/v1/auth/refresh')).statusCode).toBe(401);
    expect(await testDb().refreshToken.count({ where: { userId, revokedAt: null } })).toBe(1);

    const again = await reset(token, 'Basqa-parol-789');
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('RESET_LINK_INVALID');
  });

  it('accepts a link only once when it is used twice at the same time', async () => {
    const { email } = await registerUser(app);
    const token = await requestToken(email);
    const codes = (await Promise.all([reset(token), reset(token)])).map((r) => r.statusCode);
    expect(codes.sort()).toEqual([200, 400]);
  });

  it('rejects a link after one hour', async () => {
    const { email, password } = await registerUser(app);
    const token = await requestToken(email);
    clock.advance(60 * MINUTE);
    expect((await reset(token)).statusCode).toBe(400);
    expect((await login(email, password)).statusCode).toBe(200);
  });

  it('rejects changed tokens: another user, a later expiry, garbage', async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const [id, expiry, signature] = (await requestToken(a.email)).split('.');
    for (const token of [
      `${b.userId}.${expiry}.${signature}`,
      `${id}.${Number(expiry) + 1}.${signature}`,
      `${id}.${expiry}.`,
      `${id}.${expiry}.${signature}.x`,
      'x',
    ]) {
      expect((await reset(token)).statusCode).toBe(400);
    }
    expect((await login(a.email, a.password)).statusCode).toBe(200);
    expect((await login(b.email, b.password)).statusCode).toBe(200);
  });

  it('keeps the password rules, and a rejected password does not use up the link', async () => {
    const { email } = await registerUser(app);
    const token = await requestToken(email);
    expect((await reset(token, 'short')).json().error.code).toBe('VALIDATION_ERROR');
    expect((await reset(token)).statusCode).toBe(200);
  });
});

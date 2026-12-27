import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../src/app.ts';
import { createDb, type Db } from '../src/db.ts';
import { loadEnv } from '../src/env.ts';
import type { SendMail } from '../src/lib/mailer.ts';

/** 10 Dec 2026, 12:00 in Baku. */
export const START_TIME = new Date('2026-12-10T08:00:00.000Z');

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const DAY = 24 * 60 * MINUTE;

export class TestClock {
  current = new Date(START_TIME);
  now = () => new Date(this.current);
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

let sharedDb: Db | undefined;
export function testDb(): Db {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set');
  sharedDb ??= createDb(url);
  return sharedDb;
}

export function createTestApp(
  options: {
    authRateLimit?: number;
    clock?: TestClock;
    env?: NodeJS.ProcessEnv;
    sendMail?: SendMail;
  } = {},
) {
  const clock = options.clock ?? new TestClock();
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-123456',
    TRUST_PROXY: 'true',
    WEB_ORIGIN: 'http://localhost:3000',
    ADMIN_EMAIL: undefined,
    ADMIN_PASSWORD_HASH: undefined,
    BREVO_API_KEY: undefined,
    MAIL_FROM: undefined,
    ...options.env,
  });
  const app = buildApp({
    env,
    db: testDb(),
    now: clock.now,
    authRateLimit: options.authRateLimit ?? 10_000,
    sendMail: options.sendMail,
  });
  return { app, clock };
}

export async function resetDb(): Promise<void> {
  await testDb().$executeRawUnsafe(
    'TRUNCATE "MonthlyItemOverride", "MonthlyItemAmount", "MonthlyItem", "Transaction", "Category", "RefreshToken", "User" CASCADE',
  );
}

interface InjectedCookie {
  name: string;
  value: string;
  maxAge?: number;
  expires?: Date;
}

/** A tiny cookie jar around `app.inject`, behaving like a browser for our two cookies. */
export class Agent {
  cookies: Record<string, string> = {};
  constructor(private readonly app: FastifyInstance) {}

  async request(opts: InjectOptions) {
    const res = await this.app.inject({
      ...opts,
      cookies: { ...this.cookies, ...(opts.cookies ?? {}) },
    });
    for (const c of res.cookies as InjectedCookie[]) {
      const cleared =
        c.value === '' ||
        c.maxAge === 0 ||
        (c.expires !== undefined && c.expires.getTime() <= Date.now());
      if (cleared) delete this.cookies[c.name];
      else this.cookies[c.name] = c.value;
    }
    return res;
  }

  get = (url: string) => this.request({ method: 'GET', url });
  post = (url: string, payload?: object) =>
    this.request({ method: 'POST', url, ...(payload ? { payload } : {}) });
  patch = (url: string, payload: object) => this.request({ method: 'PATCH', url, payload });
  delete = (url: string, payload?: object) =>
    this.request({ method: 'DELETE', url, ...(payload ? { payload } : {}) });
}

let counter = 0;
export async function registerUser(app: FastifyInstance, name = 'Test') {
  const agent = new Agent(app);
  const email = `user${++counter}-${Date.now()}@example.com`;
  const password = 'Sirr-parol-123';
  const res = await agent.post('/api/v1/auth/register', { email, password, name });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  const user = res.json<{ user: { id: string } }>().user;
  return { agent, email, password, userId: user.id };
}

export async function categoryIds(agent: Agent): Promise<string[]> {
  const res = await agent.get('/api/v1/categories');
  return res.json<{ items: { id: string }[] }>().items.map((c) => c.id);
}

export async function firstCategoryId(agent: Agent, index = 0): Promise<string> {
  const id = (await categoryIds(agent))[index];
  if (!id) throw new Error('no category');
  return id;
}

/** Inserts a transaction directly (bypassing the noon rule) at an exact instant. */
export async function insertTransaction(
  userId: string,
  categoryId: string,
  amountMinor: number,
  spentAt: Date,
  description?: string,
  extra: { isEssential?: boolean | null } = {},
) {
  return testDb().transaction.create({
    data: {
      userId,
      categoryId,
      amountMinor,
      spentAt,
      description: description ?? null,
      isEssential: extra.isEssential ?? null,
    },
  });
}

interface CategoryJson {
  id: string;
  name: string;
  type: 'EXPENSE' | 'INCOME';
  isEssential: boolean;
}

/** The user's categories keyed by "TYPE:Name", e.g. `cats['INCOME:Maaş']`. */
export async function categoriesByName(agent: Agent): Promise<Record<string, CategoryJson>> {
  const res = await agent.get('/api/v1/categories');
  const items = res.json<{ items: CategoryJson[] }>().items;
  return Object.fromEntries(items.map((c) => [`${c.type}:${c.name}`, c]));
}

export interface MonthlyItemJson {
  id: string;
  type: 'EXPENSE' | 'INCOME';
  categoryId: string;
  title: string;
  isEssential: boolean;
  startMonth: string;
  endMonth: string | null;
  isRecurring: boolean;
  amounts: { effectiveFrom: string; amountMinor: number }[];
  overrides: { month: string; amountMinor: number | null; isSkipped: boolean }[];
  currentAmountMinor: number;
  isActiveThisMonth: boolean;
  isEnded: boolean;
}

/** Creates a monthly item through the API and returns it (fails the test on error). */
export async function createMonthlyItem(agent: Agent, body: object): Promise<MonthlyItemJson> {
  const res = await agent.post('/api/v1/monthly-items', body);
  if (res.statusCode !== 201) throw new Error(`monthly item: ${res.statusCode} ${res.body}`);
  return res.json<MonthlyItemJson>();
}

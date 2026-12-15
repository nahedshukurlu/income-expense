import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  START_TIME,
  createTestApp,
  firstCategoryId,
  insertTransaction,
  registerUser,
  resetDb,
  testDb,
} from '../helpers.ts';

const { app, clock } = createTestApp();

beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME); // 10 Dec 2026, 12:00 Baku
});
afterAll(async () => {
  await app.close();
});

interface ExpenseJson {
  id: string;
  categoryId: string;
  amountMinor: number;
  description: string | null;
  spentAt: string;
}

describe('expense CRUD', () => {
  it('creates an expense for today with the current time', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const res = await agent.post('/api/v1/transactions', {
      amountMinor: 1250,
      categoryId,
      description: '  Çörək və süd  ',
      date: '2026-12-10',
    });
    expect(res.statusCode).toBe(201);
    const e = res.json<ExpenseJson>();
    expect(e).toMatchObject({ amountMinor: 1250, categoryId, description: 'Çörək və süd' });
    expect(e.spentAt).toBe(START_TIME.toISOString());
  });

  it('stores a backdated expense without a time at 00:00 in the user timezone', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const res = await agent.post('/api/v1/transactions', {
      amountMinor: 500,
      categoryId,
      date: '2026-11-30',
    });
    expect(res.json<ExpenseJson>().spentAt).toBe('2026-11-29T20:00:00.000Z'); // 00:00 Baku (UTC+4)

    const nov = await agent.get('/api/v1/transactions?month=2026-11');
    expect(nov.json().items).toHaveLength(1);
  });

  it('stores a backdated expense at the chosen time', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const res = await agent.post('/api/v1/transactions', {
      amountMinor: 500,
      categoryId,
      date: '2026-11-30',
      time: '23:59',
    });
    expect(res.json<ExpenseJson>().spentAt).toBe('2026-11-30T19:59:00.000Z'); // 23:59 Baku
    const nov = await agent.get('/api/v1/transactions?month=2026-11');
    expect(nov.json().items).toHaveLength(1);
  });

  it('rejects an invalid time and a time later than now', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const bad = await agent.post('/api/v1/transactions', {
      amountMinor: 500,
      categoryId,
      date: '2026-11-30',
      time: '25:00',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION_ERROR');

    // now = 10 Dec 12:00 Baku: 18:00 today is in the future, 11:00 is not.
    const later = await agent.post('/api/v1/transactions', {
      amountMinor: 500,
      categoryId,
      date: '2026-12-10',
      time: '18:00',
    });
    expect(later.statusCode).toBe(400);
    expect(later.json().error.code).toBe('FUTURE_DATE');
    const earlier = await agent.post('/api/v1/transactions', {
      amountMinor: 500,
      categoryId,
      date: '2026-12-10',
      time: '11:00',
    });
    expect(earlier.json<ExpenseJson>().spentAt).toBe('2026-12-10T07:00:00.000Z');
  });

  it('rejects invalid input', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const cases = [
      { amountMinor: 0, categoryId, date: '2026-12-10' },
      { amountMinor: 12.5, categoryId, date: '2026-12-10' },
      { amountMinor: -100, categoryId, date: '2026-12-10' },
      { amountMinor: 100, categoryId, date: '2026-02-30' },
      { amountMinor: 100, categoryId, date: '2026-12-10', description: 'x'.repeat(501) },
      { amountMinor: 100, date: '2026-12-10' },
    ];
    for (const body of cases) {
      const res = await agent.post('/api/v1/transactions', body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('cannot use an archived category for new expenses', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    await agent.patch(`/api/v1/categories/${categoryId}`, { isArchived: true });
    const res = await agent.post('/api/v1/transactions', {
      amountMinor: 100,
      categoryId,
      date: '2026-12-10',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('CATEGORY_ARCHIVED');
  });

  it('updates amount, description, category, date and time', async () => {
    const { agent } = await registerUser(app);
    const [cat1, cat2] = [await firstCategoryId(agent, 0), await firstCategoryId(agent, 1)];
    const created = (
      await agent.post('/api/v1/transactions', {
        amountMinor: 1000,
        categoryId: cat1,
        date: '2026-12-10',
      })
    ).json<ExpenseJson>();

    const sameDay = await agent.patch(`/api/v1/transactions/${created.id}`, {
      amountMinor: 1500,
      description: 'Nahar',
      date: '2026-12-10',
    });
    expect(sameDay.statusCode).toBe(200);
    expect(sameDay.json<ExpenseJson>()).toMatchObject({
      amountMinor: 1500,
      description: 'Nahar',
      spentAt: created.spentAt,
    });

    const moved = await agent.patch(`/api/v1/transactions/${created.id}`, {
      date: '2026-12-01',
      categoryId: cat2,
      description: '',
    });
    expect(moved.json<ExpenseJson>()).toMatchObject({
      spentAt: '2026-11-30T20:00:00.000Z', // another day without a time → 00:00 Baku
      categoryId: cat2,
      description: null,
    });

    // A time alone changes the time on the current day.
    const timed = await agent.patch(`/api/v1/transactions/${created.id}`, { time: '08:15' });
    expect(timed.json<ExpenseJson>().spentAt).toBe('2026-12-01T04:15:00.000Z');
    // Another field only → the time is kept.
    const kept = await agent.patch(`/api/v1/transactions/${created.id}`, { amountMinor: 1600 });
    expect(kept.json<ExpenseJson>().spentAt).toBe('2026-12-01T04:15:00.000Z');
    // A new day with a time.
    const both = await agent.patch(`/api/v1/transactions/${created.id}`, {
      date: '2026-11-20',
      time: '21:30',
    });
    expect(both.json<ExpenseJson>().spentAt).toBe('2026-11-20T17:30:00.000Z');
  });

  it('deletes an expense', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const { id } = (
      await agent.post('/api/v1/transactions', { amountMinor: 100, categoryId, date: '2026-12-10' })
    ).json<ExpenseJson>();
    expect((await agent.delete(`/api/v1/transactions/${id}`)).statusCode).toBe(204);
    expect((await agent.delete(`/api/v1/transactions/${id}`)).statusCode).toBe(404);
    expect((await agent.patch(`/api/v1/transactions/${id}`, { amountMinor: 5 })).statusCode).toBe(
      404,
    );
  });

  it('requires authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/transactions' });
    expect(res.statusCode).toBe(401);
  });
});

describe('date picker rules', () => {
  it('a past date picked from the calendar is stored at 00:00, whatever the time now', async () => {
    for (const now of ['2026-12-09T20:30:00.000Z', '2026-12-10T19:59:00.000Z']) {
      clock.current = new Date(now); // 00:30 and 23:59 on 10 Dec in Baku
      const { agent } = await registerUser(app); // fresh login: tokens follow the clock
      const categoryId = await firstCategoryId(agent);
      const res = await agent.post('/api/v1/transactions', {
        amountMinor: 700,
        categoryId,
        date: '2026-10-05',
      });
      expect(res.json<ExpenseJson>().spentAt).toBe('2026-10-04T20:00:00.000Z');
    }
  });

  it('rejects a future date on create and on edit', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const future = await agent.post('/api/v1/transactions', {
      amountMinor: 100,
      categoryId,
      date: '2026-12-11',
    });
    expect(future.statusCode).toBe(400);
    expect(future.json().error.code).toBe('FUTURE_DATE');

    const { id } = (
      await agent.post('/api/v1/transactions', { amountMinor: 100, categoryId, date: '2026-12-10' })
    ).json<ExpenseJson>();
    const edit = await agent.patch(`/api/v1/transactions/${id}`, { date: '2026-12-11' });
    expect(edit.json().error.code).toBe('FUTURE_DATE');
  });

  it('editing without changing the date keeps the original time, even days later', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    clock.current = new Date('2026-12-03T15:47:00.000Z'); // 3 Dec, 19:47 Baku
    const created = (
      await agent.post('/api/v1/transactions', { amountMinor: 900, categoryId, date: '2026-12-03' })
    ).json<ExpenseJson>();
    expect(created.spentAt).toBe('2026-12-03T15:47:00.000Z');

    clock.current = new Date(START_TIME); // a week later
    const edited = await agent.patch(`/api/v1/transactions/${created.id}`, {
      amountMinor: 950,
      description: 'Həftəlik bazarlıq',
      date: '2026-12-03', // the form always sends the date
    });
    expect(edited.json<ExpenseJson>()).toMatchObject({
      amountMinor: 950,
      spentAt: '2026-12-03T15:47:00.000Z',
    });
  });

  it('moving an expense to another month updates both months', async () => {
    const { agent } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const post = (amountMinor: number, date: string) =>
      agent.post('/api/v1/transactions', { amountMinor, categoryId, date });
    await post(1000, '2026-11-20');
    await post(2000, '2026-12-05');
    const moving = (await post(500, '2026-12-08')).json<ExpenseJson>();

    const stats = async (m: string) =>
      (await agent.get(`/api/v1/stats/month/${m}`)).json<{
        expenseTotal: number;
        expenseCount: number;
      }>();
    expect(await stats('2026-12')).toMatchObject({ expenseTotal: 2500, expenseCount: 2 });
    expect(await stats('2026-11')).toMatchObject({ expenseTotal: 1000, expenseCount: 1 });

    const res = await agent.patch(`/api/v1/transactions/${moving.id}`, { date: '2026-11-15' });
    expect(res.json<ExpenseJson>().spentAt).toBe('2026-11-14T20:00:00.000Z');

    expect(await stats('2026-12')).toMatchObject({ expenseTotal: 2000, expenseCount: 1 });
    expect(await stats('2026-11')).toMatchObject({ expenseTotal: 1500, expenseCount: 2 });
    const months = (await agent.get('/api/v1/stats/months')).json<{ items: unknown[] }>();
    expect(months.items).toEqual([
      { month: '2026-12', incomeTotal: 0, expenseTotal: 2000, net: -2000, count: 1 },
      { month: '2026-11', incomeTotal: 0, expenseTotal: 1500, net: -1500, count: 2 },
    ]);
    const nov = (await agent.get('/api/v1/transactions?month=2026-11')).json<{
      items: ExpenseJson[];
    }>();
    expect(nov.items.map((e) => e.id)).toContain(moving.id);
    const dec = (await agent.get('/api/v1/transactions?month=2026-12')).json<{
      items: ExpenseJson[];
    }>();
    expect(dec.items.map((e) => e.id)).not.toContain(moving.id);
  });
});

describe('month filtering in Asia/Baku', () => {
  it('puts 23:59 on the last day in the old month and 00:01 on the 1st in the new month', async () => {
    const { agent, userId } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const lateNov = await insertTransaction(
      userId,
      categoryId,
      100,
      new Date('2026-11-30T19:59:00Z'),
    ); // 30 Nov 23:59 Baku
    const earlyDec = await insertTransaction(
      userId,
      categoryId,
      200,
      new Date('2026-11-30T20:01:00Z'),
    ); // 1 Dec 00:01 Baku

    const nov = (await agent.get('/api/v1/transactions?month=2026-11')).json<{
      items: ExpenseJson[];
    }>();
    const dec = (await agent.get('/api/v1/transactions?month=2026-12')).json<{
      items: ExpenseJson[];
    }>();
    expect(nov.items.map((e) => e.id)).toEqual([lateNov.id]);
    expect(dec.items.map((e) => e.id)).toEqual([earlyDec.id]);
  });

  it('recalculates months after a timezone change', async () => {
    const { agent, userId } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    await insertTransaction(userId, categoryId, 200, new Date('2026-11-30T20:01:00Z')); // Dec in Baku, Nov in UTC
    expect((await agent.get('/api/v1/transactions?month=2026-12')).json().items).toHaveLength(1);

    await agent.patch('/api/v1/auth/me', { timezone: 'UTC' });
    expect((await agent.get('/api/v1/transactions?month=2026-12')).json().items).toHaveLength(0);
    expect((await agent.get('/api/v1/transactions?month=2026-11')).json().items).toHaveLength(1);
  });

  it('filters by category', async () => {
    const { agent, userId } = await registerUser(app);
    const [a, b] = [await firstCategoryId(agent, 0), await firstCategoryId(agent, 1)];
    await insertTransaction(userId, a, 100, new Date('2026-12-05T10:00:00Z'));
    await insertTransaction(userId, b, 200, new Date('2026-12-05T11:00:00Z'));
    const res = await agent.get(`/api/v1/transactions?month=2026-12&categoryId=${b}`);
    expect(res.json().items.map((e: ExpenseJson) => e.categoryId)).toEqual([b]);
    // An empty categoryId parameter means "no filter".
    expect(
      (await agent.get('/api/v1/transactions?month=2026-12&categoryId=')).json().items,
    ).toHaveLength(2);
  });
});

describe('pagination', () => {
  it('returns pages of 30, newest first, ties broken by id, without gaps or duplicates', async () => {
    const { agent, userId } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    const base = new Date('2026-12-09T10:00:00Z').getTime();
    // 65 expenses; groups of 5 share the exact same spentAt to exercise the id tie-break.
    await testDb().transaction.createMany({
      data: Array.from({ length: 65 }, (_, i) => ({
        userId,
        categoryId,
        amountMinor: 100 + i,
        spentAt: new Date(base - Math.floor(i / 5) * 60_000),
      })),
    });

    const pages: ExpenseJson[][] = [];
    let cursor: string | null = null;
    do {
      const url: string = `/api/v1/transactions?month=2026-12${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const body: { items: ExpenseJson[]; nextCursor: string | null } = (
        await agent.get(url)
      ).json();
      pages.push(body.items);
      cursor = body.nextCursor;
    } while (cursor);

    expect(pages.map((p) => p.length)).toEqual([30, 30, 5]);
    const all = pages.flat();
    expect(new Set(all.map((e) => e.id)).size).toBe(65);
    for (let i = 1; i < all.length; i++) {
      const prev = all[i - 1]!;
      const cur = all[i]!;
      const order = prev.spentAt.localeCompare(cur.spentAt) || prev.id.localeCompare(cur.id);
      expect(order).toBeGreaterThan(0); // strictly descending by (spentAt, id)
    }
  });

  it('rejects a malformed cursor', async () => {
    const { agent } = await registerUser(app);
    const res = await agent.get('/api/v1/transactions?cursor=bm90LWEtY3Vyc29y');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_CURSOR');
  });
});

describe('CSV export', () => {
  it('exports all expenses with local dates, BOM and formula protection', async () => {
    const { agent, userId } = await registerUser(app);
    const categoryId = await firstCategoryId(agent);
    await insertTransaction(
      userId,
      categoryId,
      123456,
      new Date('2026-11-30T20:01:00Z'),
      '=HYPERLINK("x")',
    );
    const res = await agent.get('/api/v1/transactions/export.csv');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    const lines = res.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(res.body.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe('Tarix,Saat,Kateqoriya,Əsas xərc,Məbləğ (AZN),Açıqlama');
    expect(lines[1]).toBe(`2026-12-01,00:01,Ərzaq,Xeyr,1234.56,"'=HYPERLINK(""x"")"`);
  });
});

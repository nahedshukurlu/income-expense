import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  START_TIME,
  categoryIds,
  createTestApp,
  insertTransaction,
  registerUser,
  resetDb,
} from '../helpers.ts';

const { app, clock } = createTestApp();

beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME); // 10 Dec 2026, 12:00 Baku
});
afterAll(async () => {
  await app.close();
});

describe('categories', () => {
  it('creates, renames, recolors and reorders', async () => {
    const { agent } = await registerUser(app);
    const created = await agent.post('/api/v1/categories', {
      name: 'İdman',
      avatar: '⚽',
      color: '#3b82f6',
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      name: 'İdman',
      avatar: '⚽',
      color: '#3B82F6',
      sortOrder: 13, // after the 13 default expense categories
      isArchived: false,
    });

    const updated = await agent.patch(`/api/v1/categories/${created.json().id}`, {
      name: 'Fitnes',
      sortOrder: 0,
    });
    expect(updated.json()).toMatchObject({ name: 'Fitnes', sortOrder: 0 });
  });

  it('rejects duplicate names, bad colors and more than 50 categories', async () => {
    const { agent } = await registerUser(app);
    const dup = await agent.post('/api/v1/categories', {
      name: 'Ərzaq',
      avatar: '🛒',
      color: '#22C55E',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('CATEGORY_NAME_TAKEN');

    const badColor = await agent.post('/api/v1/categories', {
      name: 'X',
      avatar: '🛒',
      color: 'red',
    });
    expect(badColor.statusCode).toBe(400);

    for (let i = 0; i < 31; i++) {
      // 19 default categories (13 expense + 6 income) + 31 = 50
      const r = await agent.post('/api/v1/categories', {
        name: `Kateqoriya ${i}`,
        avatar: '📦',
        color: '#64748B',
      });
      expect(r.statusCode).toBe(201);
    }
    const overLimit = await agent.post('/api/v1/categories', {
      name: 'Artıq',
      avatar: '📦',
      color: '#64748B',
    });
    expect(overLimit.statusCode).toBe(409);
    expect(overLimit.json().error.code).toBe('CATEGORY_LIMIT_REACHED');
  });

  it('DELETE hard-deletes an unused category but archives a used one', async () => {
    const { agent, userId } = await registerUser(app);
    const [used, unused] = await categoryIds(agent);
    await insertTransaction(userId, used!, 1000, new Date('2026-12-05T10:00:00Z'));

    expect((await agent.delete(`/api/v1/categories/${unused}`)).json()).toEqual({
      result: 'deleted',
    });
    expect((await agent.delete(`/api/v1/categories/${used}`)).json()).toEqual({
      result: 'archived',
    });

    const list = (await agent.get('/api/v1/categories')).json().items as {
      id: string;
      isArchived: boolean;
    }[];
    expect(list.find((c) => c.id === unused)).toBeUndefined();
    expect(list.find((c) => c.id === used)).toMatchObject({ isArchived: true });

    // Archived category's transactions still appear in lists and stats.
    expect((await agent.get('/api/v1/transactions?month=2026-12')).json().items).toHaveLength(1);
    const stats = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(stats.expenseTotal).toBe(1000);
    expect(stats.expenseByCategory[0]).toMatchObject({ categoryId: used, total: 1000 });
  });
});

describe('stats', () => {
  async function seeded() {
    const user = await registerUser(app);
    const [food, cafe, taxi] = await categoryIds(user.agent);
    const add = (cat: string, amount: number, iso: string) =>
      insertTransaction(user.userId, cat, amount, new Date(iso));
    // November 2026 (Baku): 300,00 ₼ in total
    await add(food!, 20000, '2026-11-10T08:00:00Z');
    await add(food!, 5000, '2026-11-30T19:59:00Z'); // 30 Nov 23:59 Baku → November
    await add(cafe!, 5000, '2026-11-15T08:00:00Z');
    // December 2026 (Baku): 600,00 ₼ in total
    await add(food!, 10000, '2026-11-30T20:01:00Z'); // 1 Dec 00:01 Baku → December
    await add(food!, 20000, '2026-12-05T08:00:00Z');
    await add(cafe!, 15000, '2026-12-05T09:00:00Z');
    await add(taxi!, 15000, '2026-12-09T08:00:00Z');
    return { ...user, food: food!, cafe: cafe!, taxi: taxi! };
  }

  it('/stats/months lists months with totals and counts in the user timezone', async () => {
    const { agent } = await seeded();
    const res = await agent.get('/api/v1/stats/months');
    expect(res.json().items).toEqual([
      { month: '2026-12', incomeTotal: 0, expenseTotal: 60000, net: -60000, count: 4 },
      { month: '2026-11', incomeTotal: 0, expenseTotal: 30000, net: -30000, count: 3 },
    ]);
  });

  it('/stats/month/:month computes totals, average, change, breakdowns and top expenses', async () => {
    const { agent, food, cafe, taxi } = await seeded();
    const s = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(s).toMatchObject({
      month: '2026-12',
      expenseTotal: 60000,
      expenseCount: 4,
      dailyAverage: 6000, // 600 ₼ / 10 elapsed days (today is 10 Dec)
      previousMonthExpenseTotal: 30000,
      expenseChangePercent: 100,
    });
    expect(s.expenseByCategory).toEqual([
      expect.objectContaining({
        categoryId: food,
        name: 'Ərzaq',
        avatar: '🛒',
        color: '#22C55E',
        total: 30000,
        percent: 50,
        count: 2,
      }),
      expect.objectContaining({ categoryId: cafe, total: 15000, percent: 25, count: 1 }),
      expect.objectContaining({ categoryId: taxi, total: 15000, percent: 25, count: 1 }),
    ]);
    expect(s.byDay).toHaveLength(31);
    expect(s.byDay[0]).toEqual({ date: '2026-12-01', total: 10000 });
    expect(s.byDay[4]).toEqual({ date: '2026-12-05', total: 35000 });
    expect(s.topExpenses.map((e: { amountMinor: number }) => e.amountMinor)).toEqual([
      20000, 15000, 15000, 10000,
    ]);
  });

  it('uses all days of a past month and null change when the previous month is empty', async () => {
    const { agent } = await seeded();
    const nov = (await agent.get('/api/v1/stats/month/2026-11')).json();
    expect(nov.dailyAverage).toBe(1000); // 300 ₼ / 30 days
    expect(nov.previousMonthExpenseTotal).toBe(0);
    expect(nov.expenseChangePercent).toBeNull();
  });

  it('limits topExpenses to 5', async () => {
    const { agent, userId, food } = await seeded();
    for (let i = 0; i < 4; i++)
      await insertTransaction(userId, food, 100 + i, new Date('2026-12-06T08:00:00Z'));
    const s = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(s.topExpenses).toHaveLength(5);
  });

  it('/stats/trend returns monthly totals per category for the last N months', async () => {
    const { agent, food, cafe, taxi } = await seeded();
    const t = (await agent.get('/api/v1/stats/trend?months=6')).json();
    expect(t.months).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(t.categories.map((c: { categoryId: string }) => c.categoryId)).toEqual([
      food,
      cafe,
      taxi,
    ]);
    expect(t.series[4]).toMatchObject({
      month: '2026-11',
      total: 30000,
      byCategory: { [food]: 25000, [cafe]: 5000 },
    });
    expect(t.series[5]).toMatchObject({
      month: '2026-12',
      total: 60000,
      byCategory: { [food]: 30000, [cafe]: 15000, [taxi]: 15000 },
    });
    expect(t.series[0]).toEqual({
      month: '2026-07',
      total: 0,
      byCategory: {},
      income: 0,
      expense: 0,
      net: 0,
      essentialTotal: 0,
      essentialByCategory: {},
    });

    expect((await agent.get('/api/v1/stats/trend?months=99')).statusCode).toBe(400);
  });

  it('recomputes month buckets after a timezone change', async () => {
    const { agent } = await seeded();
    await agent.patch('/api/v1/auth/me', { timezone: 'UTC' });
    const months = (await agent.get('/api/v1/stats/months')).json().items;
    // The 1 Dec 00:01 Baku expense is 30 Nov 20:01 in UTC → moves to November.
    expect(months).toEqual([
      { month: '2026-12', incomeTotal: 0, expenseTotal: 50000, net: -50000, count: 3 },
      { month: '2026-11', incomeTotal: 0, expenseTotal: 40000, net: -40000, count: 4 },
    ]);
  });
});

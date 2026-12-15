import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  START_TIME,
  categoriesByName,
  createMonthlyItem,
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

interface TxJson {
  id: string;
  categoryId: string;
  isEssential: boolean | null;
}

/**
 * December 2026 (Baku):
 *   income      Maaş 3 000 ₼ (recurring since Nov) + Freelance 400 ₼ (one-time, Dec) = 3 400 ₼
 *   fixed       İpoteka 1 150 ₼ (recurring since Nov, essential)
 *               Musiqi 10 ₼ (recurring since Nov, not essential)               = 1 160 ₼
 *   day-level   Kommunal 100 (essential category, overridden to NOT essential)
 *               Ərzaq 300 (not essential)
 *               Sağlamlıq 50 (overridden to essential)                         =   450 ₼
 *   expenses = 1 610 ₼; essential = 1 150 + 50 = 1 200 ₼; other = 410 ₼
 * November 2026: Maaş 2 000 ₼ (overridden for Nov only), İpoteka 1 150, Musiqi 10,
 *   Mənzil 2 500 (day-level, essential) → net 2 000 − 3 660 = −1 660 ₼
 */
async function seeded() {
  const user = await registerUser(app);
  const cats = await categoriesByName(user.agent);
  const id = (key: string) => cats[key]!.id;
  const at = (iso: string) => new Date(iso);

  const salary = await createMonthlyItem(user.agent, {
    type: 'INCOME',
    categoryId: id('INCOME:Maaş'),
    title: 'Maaş',
    amountMinor: 300000,
    startMonth: '2026-11',
  });
  await user.agent.post(`/api/v1/monthly-items/${salary.id}/amount`, {
    amountMinor: 200000,
    month: '2026-11',
    scope: 'only_this_month',
  });
  await createMonthlyItem(user.agent, {
    type: 'INCOME',
    categoryId: id('INCOME:Freelance'),
    title: 'Loqo dizaynı',
    amountMinor: 40000,
    startMonth: '2026-12',
    recurring: false,
  });
  const mortgage = await createMonthlyItem(user.agent, {
    type: 'EXPENSE',
    categoryId: id('EXPENSE:İpoteka və kredit'),
    title: 'İpoteka',
    amountMinor: 115000,
    startMonth: '2026-11',
  });
  const music = await createMonthlyItem(user.agent, {
    type: 'EXPENSE',
    categoryId: id('EXPENSE:Abunəliklər'),
    title: 'Musiqi',
    amountMinor: 1000,
    startMonth: '2026-11',
    isEssential: false,
  });

  await insertTransaction(
    user.userId,
    id('EXPENSE:Kommunal'),
    10000,
    at('2026-12-03T08:00:00Z'),
    undefined,
    {
      isEssential: false,
    },
  );
  await insertTransaction(user.userId, id('EXPENSE:Ərzaq'), 30000, at('2026-12-04T08:00:00Z'));
  await insertTransaction(
    user.userId,
    id('EXPENSE:Sağlamlıq'),
    5000,
    at('2026-12-07T08:00:00Z'),
    undefined,
    {
      isEssential: true,
    },
  );
  await insertTransaction(user.userId, id('EXPENSE:Mənzil'), 250000, at('2026-11-02T08:00:00Z'));
  return { ...user, id, salary, mortgage, music };
}

describe('/stats/month with monthly items', () => {
  it('income from monthly items; expenses = fixed + day-level; net and savings rate', async () => {
    const { agent, id } = await seeded();
    const s = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(s).toMatchObject({
      incomeTotal: 340000,
      incomeCount: 2,
      fixedExpenseTotal: 116000,
      dailyExpenseTotal: 45000,
      expenseTotal: 161000,
      expenseCount: 5,
      net: 179000,
      savingsRate: 52.6, // 1 790 / 3 400
      previousMonthNet: -166000,
      previousMonthExpenseTotal: 366000,
    });
    expect(s.incomeByCategory).toEqual([
      expect.objectContaining({ categoryId: id('INCOME:Maaş'), total: 300000, percent: 88.2 }),
      expect.objectContaining({ categoryId: id('INCOME:Freelance'), total: 40000, percent: 11.8 }),
    ]);
    // byCategory includes fixed expenses.
    expect(s.expenseByCategory[0]).toMatchObject({
      categoryId: id('EXPENSE:İpoteka və kredit'),
      total: 115000,
    });
    // byDay and topExpenses are day-level only.
    expect(s.byDay.reduce((sum: number, d: { total: number }) => sum + d.total, 0)).toBe(45000);
    expect(s.topExpenses).toHaveLength(3);
  });

  it('dailyAverage uses day-level expenses only', async () => {
    const { agent } = await seeded();
    const s = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(s.dailyAverage).toBe(4500); // 450 ₼ / 10 days (fixed 1 160 ₼ not included)
  });

  it('essential split includes essential monthly items', async () => {
    const { agent, id } = await seeded();
    const s = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(s).toMatchObject({
      essentialTotal: 120000, // mortgage (item) + medicine (override true)
      otherTotal: 41000, // music (item) + groceries + utilities (override false)
      remainingAfterEssential: 220000,
    });
    expect(s.essentialByCategory).toEqual([
      expect.objectContaining({ categoryId: id('EXPENSE:İpoteka və kredit'), total: 115000 }),
      expect.objectContaining({ categoryId: id('EXPENSE:Sağlamlıq'), total: 5000 }),
    ]);
  });

  it('?essential=true|false narrows expense figures (fixed and day-level)', async () => {
    const { agent } = await seeded();
    const essential = (await agent.get('/api/v1/stats/month/2026-12?essential=true')).json();
    expect(essential).toMatchObject({
      expenseTotal: 120000,
      fixedExpenseTotal: 115000,
      dailyExpenseTotal: 5000,
      dailyAverage: 500,
      incomeTotal: 340000,
      net: 179000,
    });
    const other = (await agent.get('/api/v1/stats/month/2026-12?essential=false')).json();
    expect(other).toMatchObject({ expenseTotal: 41000, fixedExpenseTotal: 1000 });
  });

  it('a skipped month drops the item from that month only', async () => {
    const { agent, mortgage } = await seeded();
    await agent.post(`/api/v1/monthly-items/${mortgage.id}/skip`, { month: '2026-12' });
    const dec = (await agent.get('/api/v1/stats/month/2026-12')).json();
    expect(dec).toMatchObject({ fixedExpenseTotal: 1000, essentialTotal: 5000 });
    const nov = (await agent.get('/api/v1/stats/month/2026-11')).json();
    expect(nov.fixedExpenseTotal).toBe(116000);
  });

  it('savingsRate is null for a month without income', async () => {
    const { agent, salary, userId, id } = await seeded();
    await agent.post(`/api/v1/monthly-items/${salary.id}/skip`, { month: '2026-11' });
    await insertTransaction(userId, id('EXPENSE:Ərzaq'), 1000, new Date('2026-10-10T08:00:00Z'));
    const nov = (await agent.get('/api/v1/stats/month/2026-11')).json();
    expect(nov).toMatchObject({ incomeTotal: 0, savingsRate: null });
    const oct = (await agent.get('/api/v1/stats/month/2026-10')).json();
    expect(oct).toMatchObject({ incomeTotal: 0, expenseTotal: 1000, savingsRate: null });
  });

  it('recurring items generate no data for future months', async () => {
    const { agent } = await seeded();
    const jan = (await agent.get('/api/v1/stats/month/2027-01')).json();
    expect(jan).toMatchObject({ incomeTotal: 0, expenseTotal: 0, net: 0, expenseCount: 0 });
    expect(jan.previousMonthNet).toBe(179000);
  });
});

describe('/stats/months and /stats/trend', () => {
  it('months run from the earliest data to the current month, never beyond', async () => {
    const { agent, userId, id } = await seeded();
    expect((await agent.get('/api/v1/stats/months')).json().items).toEqual([
      { month: '2026-12', incomeTotal: 340000, expenseTotal: 161000, net: 179000, count: 7 },
      { month: '2026-11', incomeTotal: 200000, expenseTotal: 366000, net: -166000, count: 4 },
    ]);

    // An item starting earlier extends the range; empty months in between are included.
    await createMonthlyItem(agent, {
      type: 'INCOME',
      categoryId: id('INCOME:Hədiyyə'),
      title: 'Hədiyyə',
      amountMinor: 5000,
      startMonth: '2026-08',
      recurring: false,
    });
    // A day-level expense in September.
    await insertTransaction(userId, id('EXPENSE:Ərzaq'), 700, new Date('2026-09-15T08:00:00Z'));
    const months = (await agent.get('/api/v1/stats/months')).json().items;
    expect(months.map((m: { month: string }) => m.month)).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
      '2026-09',
      '2026-08',
    ]);
    expect(months[2]).toEqual({
      month: '2026-10',
      incomeTotal: 0,
      expenseTotal: 0,
      net: 0,
      count: 0,
    });

    // essential=false narrows the expense column only.
    expect((await agent.get('/api/v1/stats/months?essential=false')).json().items[0]).toEqual({
      month: '2026-12',
      incomeTotal: 340000,
      expenseTotal: 41000,
      net: 179000,
      count: 7,
    });
  });

  it('a user without any data has no months', async () => {
    const { agent } = await registerUser(app);
    expect((await agent.get('/api/v1/stats/months')).json().items).toEqual([]);
  });

  it('trend: income vs expense with monthly items; essential view includes essential items', async () => {
    const { agent, id } = await seeded();
    const t = (await agent.get('/api/v1/stats/trend?months=3')).json();
    expect(t.months).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(t.series[0]).toMatchObject({ income: 0, expense: 0, net: 0 });
    expect(t.series[1]).toMatchObject({
      month: '2026-11',
      income: 200000,
      expense: 366000,
      net: -166000,
      essentialTotal: 365000,
      essentialByCategory: {
        [id('EXPENSE:Mənzil')]: 250000,
        [id('EXPENSE:İpoteka və kredit')]: 115000,
      },
    });
    expect(t.series[2]).toMatchObject({
      income: 340000,
      expense: 161000,
      net: 179000,
      essentialTotal: 120000,
    });
    expect(t.essentialCategories.map((c: { categoryId: string }) => c.categoryId)).toEqual([
      id('EXPENSE:Mənzil'),
      id('EXPENSE:İpoteka və kredit'),
      id('EXPENSE:Sağlamlıq'),
    ]);
  });
});

describe('transactions are day-level expenses only', () => {
  it('rejects an income category and has no type field', async () => {
    const { agent, id } = await seeded();
    const income = await agent.post('/api/v1/transactions', {
      type: 'INCOME',
      amountMinor: 100,
      categoryId: id('INCOME:Maaş'),
      date: '2026-12-01',
    });
    expect(income.statusCode).toBe(400);
    expect(income.json().error.code).toBe('CATEGORY_TYPE_MISMATCH');

    const expense = await agent.post('/api/v1/transactions', {
      amountMinor: 100,
      categoryId: id('EXPENSE:Ərzaq'),
      isEssential: true,
      date: '2026-12-01',
    });
    expect(expense.statusCode).toBe(201);
    expect(expense.json<TxJson>()).not.toHaveProperty('type');

    const list = (await agent.get('/api/v1/transactions?month=2026-12&essential=true')).json();
    expect(list.items).toHaveLength(2); // medicine (override) + the new one
  });

  it('income categories cannot be essential', async () => {
    const { agent, id } = await seeded();
    const update = await agent.patch(`/api/v1/categories/${id('INCOME:Maaş')}`, {
      isEssential: true,
    });
    expect(update.statusCode).toBe(400);
  });
});

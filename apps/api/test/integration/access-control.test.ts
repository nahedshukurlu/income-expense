import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  firstCategoryId,
  insertTransaction,
  registerUser,
  resetDb,
  testDb,
} from '../helpers.ts';

const { app } = createTestApp();

beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await app.close();
});

async function twoUsers() {
  const a = await registerUser(app, 'A');
  const b = await registerUser(app, 'B');
  const aCategory = await firstCategoryId(a.agent);
  const bCategory = await firstCategoryId(b.agent);
  const aExpense = await insertTransaction(
    a.userId,
    aCategory,
    4200,
    new Date('2026-12-05T10:00:00Z'),
    'A-nın xərci',
  );
  return { a, b, aCategory, bCategory, aExpense };
}

describe('user B cannot touch user A’s expenses', () => {
  it('cannot read them in lists, stats or export', async () => {
    const { b } = await twoUsers();
    expect((await b.agent.get('/api/v1/transactions')).json().items).toEqual([]);
    expect((await b.agent.get('/api/v1/transactions?month=2026-12')).json().items).toEqual([]);
    expect((await b.agent.get('/api/v1/stats/months')).json().items).toEqual([]);
    expect((await b.agent.get('/api/v1/stats/month/2026-12')).json()).toMatchObject({
      expenseTotal: 0,
      expenseCount: 0,
      incomeTotal: 0,
      topExpenses: [],
    });
    expect((await b.agent.get('/api/v1/transactions/export.csv')).body).not.toContain(
      'A-nın xərci',
    );
  });

  it('cannot read them by filtering with A’s category id', async () => {
    const { b, aCategory } = await twoUsers();
    expect(
      (await b.agent.get(`/api/v1/transactions?categoryId=${aCategory}`)).json().items,
    ).toEqual([]);
  });

  it('cannot edit them', async () => {
    const { b, aExpense } = await twoUsers();
    const res = await b.agent.patch(`/api/v1/transactions/${aExpense.id}`, { amountMinor: 1 });
    expect(res.statusCode).toBe(404);
    const stored = await testDb().transaction.findUniqueOrThrow({ where: { id: aExpense.id } });
    expect(stored.amountMinor).toBe(4200);
  });

  it('cannot delete them', async () => {
    const { b, aExpense } = await twoUsers();
    expect((await b.agent.delete(`/api/v1/transactions/${aExpense.id}`)).statusCode).toBe(404);
    expect(await testDb().transaction.count({ where: { id: aExpense.id } })).toBe(1);
  });

  it('cannot move own expenses into A’s category or create expenses there', async () => {
    const { b, aCategory, bCategory } = await twoUsers();
    const create = await b.agent.post('/api/v1/transactions', {
      amountMinor: 100,
      categoryId: aCategory,
      date: '2026-12-10',
    });
    expect(create.statusCode).toBe(404);

    const own = await b.agent.post('/api/v1/transactions', {
      amountMinor: 100,
      categoryId: bCategory,
      date: '2026-12-10',
    });
    const move = await b.agent.patch(`/api/v1/transactions/${own.json().id}`, {
      categoryId: aCategory,
    });
    expect(move.statusCode).toBe(404);
  });

  it('the database itself forbids linking an expense to another user’s category', async () => {
    const { b, aCategory } = await twoUsers();
    await expect(insertTransaction(b.userId, aCategory, 100, new Date())).rejects.toThrow();
  });
});

describe('user B cannot touch user A’s categories', () => {
  it('cannot see, edit or delete them', async () => {
    const { b, aCategory } = await twoUsers();
    const ids = (await b.agent.get('/api/v1/categories'))
      .json()
      .items.map((c: { id: string }) => c.id);
    expect(ids).not.toContain(aCategory);

    expect(
      (await b.agent.patch(`/api/v1/categories/${aCategory}`, { name: 'Hack' })).statusCode,
    ).toBe(404);
    expect(
      (await b.agent.patch(`/api/v1/categories/${aCategory}`, { isArchived: true })).statusCode,
    ).toBe(404);
    expect((await b.agent.delete(`/api/v1/categories/${aCategory}`)).statusCode).toBe(404);

    const stored = await testDb().category.findUniqueOrThrow({ where: { id: aCategory } });
    expect(stored).toMatchObject({ name: 'Ərzaq', isArchived: false });
  });
});

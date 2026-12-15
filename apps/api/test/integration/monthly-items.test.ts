import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  START_TIME,
  categoriesByName,
  createMonthlyItem,
  createTestApp,
  registerUser,
  resetDb,
  type MonthlyItemJson,
} from '../helpers.ts';

const { app, clock } = createTestApp();

beforeEach(async () => {
  await resetDb();
  clock.current = new Date(START_TIME); // 10 Dec 2026, 12:00 Baku → current month 2026-12
});
afterAll(async () => {
  await app.close();
});

const base = '/api/v1/monthly-items';

async function userWithSalary() {
  const user = await registerUser(app);
  const cats = await categoriesByName(user.agent);
  const salary = await createMonthlyItem(user.agent, {
    type: 'INCOME',
    categoryId: cats['INCOME:Maaş']!.id,
    title: 'Maaş',
    amountMinor: 250000,
    startMonth: '2026-03',
  });
  /** The item as it applies to `month` (undefined when it doesn't). */
  const inMonth = async (month: string) => {
    const res = await user.agent.get(`${base}?month=${month}`);
    expect(res.statusCode).toBe(200);
    return res
      .json<{
        items: (MonthlyItemJson & {
          amountMinor: number;
          isOverridden: boolean;
          isSkipped: boolean;
        })[];
      }>()
      .items.find((i) => i.id === salary.id);
  };
  return { ...user, cats, salary, inMonth };
}

describe('creating monthly items', () => {
  it('recurring by default, one-time when recurring is false', async () => {
    const { agent, cats, salary } = await userWithSalary();
    expect(salary).toMatchObject({
      type: 'INCOME',
      title: 'Maaş',
      startMonth: '2026-03',
      endMonth: null,
      isRecurring: true,
      isEssential: false,
      amounts: [{ effectiveFrom: '2026-03', amountMinor: 250000 }],
      currentAmountMinor: 250000,
      isActiveThisMonth: true,
    });

    const bonus = await createMonthlyItem(agent, {
      type: 'INCOME',
      categoryId: cats['INCOME:Bonus']!.id,
      title: 'Dekabr bonusu',
      amountMinor: 80000,
      startMonth: '2026-12',
      recurring: false,
      endMonth: '2027-05', // ignored for one-time items
    });
    expect(bonus).toMatchObject({ startMonth: '2026-12', endMonth: '2026-12', isRecurring: false });
  });

  it('fixed expenses are essential by default; income never', async () => {
    const { agent, cats } = await userWithSalary();
    const mortgage = await createMonthlyItem(agent, {
      type: 'EXPENSE',
      categoryId: cats['EXPENSE:İpoteka və kredit']!.id,
      title: 'İpoteka',
      amountMinor: 115000,
      startMonth: '2024-03',
      endMonth: '2035-02',
    });
    expect(mortgage).toMatchObject({ isEssential: true, endMonth: '2035-02' });

    const notEssential = await createMonthlyItem(agent, {
      type: 'EXPENSE',
      categoryId: cats['EXPENSE:Abunəliklər']!.id,
      title: 'Musiqi',
      amountMinor: 699,
      startMonth: '2026-01',
      isEssential: false,
    });
    expect(notEssential.isEssential).toBe(false);

    const essentialIncome = await agent.post(base, {
      type: 'INCOME',
      categoryId: cats['INCOME:Maaş']!.id,
      title: 'X',
      amountMinor: 1,
      startMonth: '2026-01',
      isEssential: true,
    });
    expect(essentialIncome.statusCode).toBe(400);
  });

  it('the category type must match the item type', async () => {
    const { agent, cats } = await userWithSalary();
    const res = await agent.post(base, {
      type: 'INCOME',
      categoryId: cats['EXPENSE:Ərzaq']!.id,
      title: 'Səhv',
      amountMinor: 100,
      startMonth: '2026-12',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('CATEGORY_TYPE_MISMATCH');
  });

  it('validates months and amounts', async () => {
    const { agent, cats } = await userWithSalary();
    const body = {
      type: 'INCOME',
      categoryId: cats['INCOME:Maaş']!.id,
      title: 'Maaş',
      amountMinor: 100,
      startMonth: '2026-12',
    };
    expect((await agent.post(base, { ...body, startMonth: '2026-13' })).statusCode).toBe(400);
    expect((await agent.post(base, { ...body, endMonth: '2026-11' })).statusCode).toBe(400);
    expect((await agent.post(base, { ...body, amountMinor: 0 })).statusCode).toBe(400);
    expect((await agent.post(base, { ...body, title: '  ' })).statusCode).toBe(400);
  });
});

describe('which months an item applies to (GET ?month=)', () => {
  it('from startMonth on, never before', async () => {
    const { inMonth } = await userWithSalary();
    expect(await inMonth('2026-02')).toBeUndefined();
    expect(await inMonth('2026-03')).toMatchObject({ amountMinor: 250000, isRecurring: true });
    expect(await inMonth('2026-12')).toMatchObject({ amountMinor: 250000 });
  });

  it('GET without month lists every item with its history', async () => {
    const { agent, salary } = await userWithSalary();
    const res = await agent.get(base);
    expect(res.json().items).toEqual([expect.objectContaining({ id: salary.id })]);
    expect((await agent.get(`${base}?month=2026-1`)).statusCode).toBe(400);
  });
});

describe('changing the amount', () => {
  it('only this month → an override for that month only', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    const res = await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 200000,
      month: '2026-06',
      scope: 'only_this_month',
    });
    expect(res.statusCode).toBe(200);
    expect(await inMonth('2026-06')).toMatchObject({ amountMinor: 200000, isOverridden: true });
    expect(await inMonth('2026-05')).toMatchObject({ amountMinor: 250000, isOverridden: false });
    expect(await inMonth('2026-07')).toMatchObject({ amountMinor: 250000 });
  });

  it('from this month → a new version, earlier months unchanged', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 300000,
      month: '2026-09',
      scope: 'from_this_month',
    });
    // A later change from an earlier month replaces later versions.
    const res = await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 280000,
      month: '2026-07',
      scope: 'from_this_month',
    });
    expect(res.json<MonthlyItemJson>().amounts).toEqual([
      { effectiveFrom: '2026-03', amountMinor: 250000 },
      { effectiveFrom: '2026-07', amountMinor: 280000 },
    ]);
    expect((await inMonth('2026-06'))!.amountMinor).toBe(250000);
    expect((await inMonth('2026-07'))!.amountMinor).toBe(280000);
    expect((await inMonth('2026-12'))!.amountMinor).toBe(280000);
  });

  it('all months → one version from startMonth; skipped months stay skipped', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 300000,
      month: '2026-09',
      scope: 'from_this_month',
    });
    await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 1000,
      month: '2026-05',
      scope: 'only_this_month',
    });
    await agent.post(`${base}/${salary.id}/skip`, { month: '2026-04' });
    const res = await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 270000,
      month: '2026-12',
      scope: 'all_months',
    });
    expect(res.json<MonthlyItemJson>()).toMatchObject({
      amounts: [{ effectiveFrom: '2026-03', amountMinor: 270000 }],
      overrides: [{ month: '2026-04', amountMinor: null, isSkipped: true }],
    });
    expect((await inMonth('2026-03'))!.amountMinor).toBe(270000);
    expect((await inMonth('2026-05'))!.amountMinor).toBe(270000);
    expect(await inMonth('2026-04')).toMatchObject({ isSkipped: true });
  });

  it('rejects a month outside the period', async () => {
    const { agent, salary } = await userWithSalary();
    const res = await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 1,
      month: '2026-01',
      scope: 'only_this_month',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('MONTH_OUT_OF_RANGE');
  });
});

describe('skip, restore, stop and delete', () => {
  it('skip removes one month only; restore brings it back', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    expect((await agent.post(`${base}/${salary.id}/skip`, { month: '2026-11' })).statusCode).toBe(
      200,
    );
    expect(await inMonth('2026-11')).toMatchObject({ isSkipped: true });
    expect(await inMonth('2026-10')).toMatchObject({ isSkipped: false });

    const restored = await agent.delete(`${base}/${salary.id}/skip`, { month: '2026-11' });
    expect(restored.statusCode).toBe(200);
    expect(restored.json<MonthlyItemJson>().overrides).toEqual([]);
    expect(await inMonth('2026-11')).toMatchObject({ isSkipped: false, amountMinor: 250000 });
  });

  it('restoring keeps an amount override of that month', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 1000,
      month: '2026-11',
      scope: 'only_this_month',
    });
    await agent.post(`${base}/${salary.id}/skip`, { month: '2026-11' });
    await agent.delete(`${base}/${salary.id}/skip`, { month: '2026-11' });
    expect(await inMonth('2026-11')).toMatchObject({ amountMinor: 1000, isSkipped: false });
  });

  it('stop from a month sets endMonth to the month before', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    const res = await agent.post(`${base}/${salary.id}/stop`, { month: '2026-11' });
    expect(res.json<MonthlyItemJson>()).toMatchObject({
      endMonth: '2026-10',
      isEnded: true,
      isActiveThisMonth: false,
    });
    expect(await inMonth('2026-10')).toBeDefined();
    expect(await inMonth('2026-11')).toBeUndefined();
  });

  it('stopping at or before the start month is rejected with a hint to delete', async () => {
    const { agent, salary } = await userWithSalary();
    const res = await agent.post(`${base}/${salary.id}/stop`, { month: '2026-03' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: 'STOP_BEFORE_START' });
    expect(res.json().error.message).toContain('silin');
  });

  it('PATCH edits title, category, essential and end month', async () => {
    const { agent, cats, salary } = await userWithSalary();
    const res = await agent.patch(`${base}/${salary.id}`, {
      title: 'Əsas iş',
      categoryId: cats['INCOME:Freelance']!.id,
      endMonth: '2027-06',
    });
    expect(res.json<MonthlyItemJson>()).toMatchObject({
      title: 'Əsas iş',
      categoryId: cats['INCOME:Freelance']!.id,
      endMonth: '2027-06',
    });
    expect((await agent.patch(`${base}/${salary.id}`, { endMonth: '2026-01' })).statusCode).toBe(
      400,
    );
    expect(
      (await agent.patch(`${base}/${salary.id}`, { categoryId: cats['EXPENSE:Ərzaq']!.id }))
        .statusCode,
    ).toBe(400);
    expect((await agent.patch(`${base}/${salary.id}`, { isEssential: true })).statusCode).toBe(400);
    expect((await agent.patch(`${base}/${salary.id}`, { endMonth: null })).json().endMonth).toBe(
      null,
    );
  });

  it('DELETE removes the item with its whole history', async () => {
    const { agent, salary, inMonth } = await userWithSalary();
    await agent.post(`${base}/${salary.id}/skip`, { month: '2026-05' });
    expect((await agent.delete(`${base}/${salary.id}`)).statusCode).toBe(204);
    expect(await inMonth('2026-04')).toBeUndefined();
    expect((await agent.get(base)).json().items).toEqual([]);
    expect((await agent.delete(`${base}/${salary.id}`)).statusCode).toBe(404);
  });

  it('a category used by a monthly item is archived, not deleted', async () => {
    const { agent, cats } = await userWithSalary();
    const res = await agent.delete(`/api/v1/categories/${cats['INCOME:Maaş']!.id}`);
    expect(res.json()).toEqual({ result: 'archived' });
  });
});

describe('access control', () => {
  it('user A cannot read or change user B’s items', async () => {
    const a = await userWithSalary();
    const b = await userWithSalary();
    const id = b.salary.id;

    expect((await a.agent.get(base)).json().items.map((i: MonthlyItemJson) => i.id)).toEqual([
      a.salary.id,
    ]);
    const attempts = [
      a.agent.patch(`${base}/${id}`, { title: 'Oğurluq' }),
      a.agent.post(`${base}/${id}/amount`, {
        amountMinor: 1,
        month: '2026-12',
        scope: 'all_months',
      }),
      a.agent.post(`${base}/${id}/skip`, { month: '2026-12' }),
      a.agent.delete(`${base}/${id}/skip`, { month: '2026-12' }),
      a.agent.post(`${base}/${id}/stop`, { month: '2026-12' }),
      a.agent.delete(`${base}/${id}`),
    ];
    for (const res of await Promise.all(attempts)) expect(res.statusCode).toBe(404);

    // A can't use B's category either.
    const foreignCategory = await a.agent.post(base, {
      type: 'INCOME',
      categoryId: b.cats['INCOME:Maaş']!.id,
      title: 'X',
      amountMinor: 1,
      startMonth: '2026-12',
    });
    expect(foreignCategory.statusCode).toBe(404);

    expect((await b.agent.get(base)).json().items[0]).toMatchObject({
      id,
      title: 'Maaş',
      endMonth: null,
      overrides: [],
      amounts: [{ effectiveFrom: '2026-03', amountMinor: 250000 }],
    });
  });

  it('requires a session', async () => {
    const res = await app.inject({ method: 'GET', url: base });
    expect(res.statusCode).toBe(401);
  });
});

describe('CSV export of monthly items', () => {
  it('one row per item with the amount history', async () => {
    const { agent, cats, salary } = await userWithSalary();
    await agent.post(`${base}/${salary.id}/amount`, {
      amountMinor: 300000,
      month: '2026-09',
      scope: 'from_this_month',
    });
    await agent.post(`${base}/${salary.id}/skip`, { month: '2026-10' });
    await createMonthlyItem(agent, {
      type: 'EXPENSE',
      categoryId: cats['EXPENSE:İpoteka və kredit']!.id,
      title: 'İpoteka',
      amountMinor: 115000,
      startMonth: '2024-03',
      endMonth: '2035-02',
    });
    const res = await agent.get(`${base}/export.csv`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const lines = res.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toBe(
      'Ad,Növ,Kateqoriya,Əsas xərc,Başlanğıc ayı,Bitmə ayı,Məbləğ tarixçəsi (AZN),İstisnalar',
    );
    expect(lines).toContain(
      'Maaş,Gəlir,Maaş,,2026-03,,2026-03: 2500.00; 2026-09: 3000.00,2026-10: ləğv edilib',
    );
    expect(lines).toContain(
      'İpoteka,Sabit xərc,İpoteka və kredit,Bəli,2024-03,2035-02,2024-03: 1150.00,',
    );
  });
});

import { describe, expect, it } from 'vitest';
import {
  endMonthWhenStopped,
  isRecurringItem,
  monthlyAmountFor,
  monthsBetween,
  resolveMonthlyItem,
  versionAmountFor,
  type MonthlyItemLike,
} from './monthly';
import { createMonthlyItemBodySchema } from './schemas/monthly-item';

const item = (extra: Partial<MonthlyItemLike> = {}): MonthlyItemLike => ({
  startMonth: '2026-03',
  endMonth: null,
  amounts: [{ effectiveFrom: '2026-03', amountMinor: 250_000 }],
  overrides: [],
  ...extra,
});

describe('which months an item applies to', () => {
  it('applies from startMonth onward, not before', () => {
    const salary = item();
    expect(monthlyAmountFor(salary, '2026-02')).toBe(0);
    expect(resolveMonthlyItem(salary, '2026-02')).toBeNull();
    expect(monthlyAmountFor(salary, '2026-03')).toBe(250_000);
    expect(monthlyAmountFor(salary, '2030-12')).toBe(250_000);
  });

  it('stops after endMonth', () => {
    const loan = item({ endMonth: '2026-06' });
    expect(monthlyAmountFor(loan, '2026-06')).toBe(250_000);
    expect(monthlyAmountFor(loan, '2026-07')).toBe(0);
  });

  it('a one-time item applies only to its own month', () => {
    const bonus = item({
      startMonth: '2026-12',
      endMonth: '2026-12',
      amounts: [{ effectiveFrom: '2026-12', amountMinor: 80_000 }],
    });
    expect(isRecurringItem(bonus)).toBe(false);
    expect(monthlyAmountFor(bonus, '2026-11')).toBe(0);
    expect(monthlyAmountFor(bonus, '2026-12')).toBe(80_000);
    expect(monthlyAmountFor(bonus, '2027-01')).toBe(0);
  });

  it('recurring = no end, or an end after the start', () => {
    expect(isRecurringItem(item())).toBe(true);
    expect(isRecurringItem(item({ endMonth: '2026-04' }))).toBe(true);
  });
});

describe('amount versions', () => {
  it('a change "from this month" keeps earlier months unchanged', () => {
    const salary = item({
      amounts: [
        { effectiveFrom: '2026-03', amountMinor: 250_000 },
        { effectiveFrom: '2026-09', amountMinor: 300_000 },
      ],
    });
    expect(monthlyAmountFor(salary, '2026-08')).toBe(250_000);
    expect(monthlyAmountFor(salary, '2026-09')).toBe(300_000);
    expect(monthlyAmountFor(salary, '2027-01')).toBe(300_000);
  });

  it('picks the latest effectiveFrom ≤ month regardless of order', () => {
    expect(
      versionAmountFor(
        [
          { effectiveFrom: '2026-09', amountMinor: 3 },
          { effectiveFrom: '2026-03', amountMinor: 1 },
          { effectiveFrom: '2026-06', amountMinor: 2 },
        ],
        '2026-07',
      ),
    ).toBe(2);
  });
});

describe('overrides', () => {
  it('an amount override changes a single month only', () => {
    const salary = item({
      overrides: [{ month: '2026-05', amountMinor: 200_000, isSkipped: false }],
    });
    expect(resolveMonthlyItem(salary, '2026-05')).toMatchObject({
      amountMinor: 200_000,
      isOverridden: true,
      counts: true,
    });
    expect(monthlyAmountFor(salary, '2026-04')).toBe(250_000);
    expect(monthlyAmountFor(salary, '2026-06')).toBe(250_000);
  });

  it('a skip removes the item from that month only, and still returns it', () => {
    const rent = item({ overrides: [{ month: '2026-05', amountMinor: null, isSkipped: true }] });
    expect(monthlyAmountFor(rent, '2026-05')).toBe(0);
    expect(resolveMonthlyItem(rent, '2026-05')).toMatchObject({ isSkipped: true, counts: false });
    expect(monthlyAmountFor(rent, '2026-06')).toBe(250_000);
  });

  it('restoring a skip brings the month back', () => {
    const restored = item({
      overrides: [{ month: '2026-05', amountMinor: null, isSkipped: false }],
    });
    expect(monthlyAmountFor(restored, '2026-05')).toBe(250_000);
  });
});

describe('stop from a month', () => {
  it('ends the item in the previous month', () => {
    expect(endMonthWhenStopped(item(), '2026-09')).toBe('2026-08');
    expect(endMonthWhenStopped(item(), '2027-01')).toBe('2026-12');
  });

  it('never extends an earlier end', () => {
    expect(endMonthWhenStopped(item({ endMonth: '2026-05' }), '2026-09')).toBe('2026-05');
  });

  it('is rejected (null) when it would end before the start', () => {
    expect(endMonthWhenStopped(item(), '2026-03')).toBeNull();
    expect(endMonthWhenStopped(item(), '2026-01')).toBeNull();
    expect(endMonthWhenStopped(item(), '2026-04')).toBe('2026-03');
  });
});

describe('monthsBetween', () => {
  it('lists months inclusive across a year boundary', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(monthsBetween('2027-01', '2026-12')).toEqual([]);
  });
});

describe('create body', () => {
  const base = {
    type: 'INCOME',
    categoryId: 'c1',
    title: ' Maaş ',
    amountMinor: 1,
    startMonth: '2026-12',
  } as const;

  it('defaults to recurring and trims the title', () => {
    expect(createMonthlyItemBodySchema.parse(base)).toMatchObject({
      recurring: true,
      title: 'Maaş',
    });
  });

  it('rejects an end before the start and essential income', () => {
    expect(createMonthlyItemBodySchema.safeParse({ ...base, endMonth: '2026-11' }).success).toBe(
      false,
    );
    expect(createMonthlyItemBodySchema.safeParse({ ...base, isEssential: true }).success).toBe(
      false,
    );
    expect(
      createMonthlyItemBodySchema.safeParse({ ...base, type: 'EXPENSE', isEssential: true })
        .success,
    ).toBe(true);
  });
});

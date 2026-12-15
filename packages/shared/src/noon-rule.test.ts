import { describe, expect, it } from 'vitest';
import { monthKeyOf, resolveSpentAt, dayKeyOf, timeKeyOf } from './month';

const BAKU = 'Asia/Baku';

describe('resolveSpentAt (date + optional time of a day-level expense)', () => {
  // "now" = 10 Dec 2026, 09:15 in Baku (05:15 UTC)
  const now = new Date('2026-12-10T05:15:00Z');

  it('uses the current moment when the date is today', () => {
    expect(resolveSpentAt('2026-12-10', BAKU, now).toISOString()).toBe(now.toISOString());
  });

  it('uses 00:00 Baku time for a past date without a time', () => {
    expect(resolveSpentAt('2026-12-03', BAKU, now).toISOString()).toBe('2026-12-02T20:00:00.000Z');
    expect(dayKeyOf(resolveSpentAt('2026-12-03', BAKU, now), BAKU)).toBe('2026-12-03');
  });

  it('uses the chosen time on that day in the user timezone', () => {
    const spentAt = resolveSpentAt('2026-12-03', BAKU, now, '19:47');
    expect(spentAt.toISOString()).toBe('2026-12-03T15:47:00.000Z');
    expect(timeKeyOf(spentAt, BAKU)).toBe('19:47');
    expect(resolveSpentAt('2026-12-03', BAKU, now, '00:00').toISOString()).toBe(
      '2026-12-02T20:00:00.000Z',
    );
    expect(resolveSpentAt('2026-12-03', BAKU, now, '23:59').toISOString()).toBe(
      '2026-12-03T19:59:00.000Z',
    );
  });

  it('a chosen time today can lie in the future (callers reject it)', () => {
    expect(resolveSpentAt('2026-12-10', BAKU, now, '18:00').getTime()).toBeGreaterThan(
      now.getTime(),
    );
  });

  it('rejects an invalid time', () => {
    expect(() => resolveSpentAt('2026-12-03', BAKU, now, '24:00')).toThrow(RangeError);
    expect(() => resolveSpentAt('2026-12-03', BAKU, now, '7:5')).toThrow(RangeError);
  });

  it('keeps a backdated last-day-of-month expense in that month', () => {
    const spentAt = resolveSpentAt('2026-11-30', BAKU, now);
    expect(monthKeyOf(spentAt, BAKU)).toBe('2026-11');
    expect(dayKeyOf(spentAt, BAKU)).toBe('2026-11-30');
  });

  it('keeps a backdated 1st-of-month expense in that month', () => {
    const spentAt = resolveSpentAt('2026-12-01', BAKU, now);
    expect(monthKeyOf(spentAt, BAKU)).toBe('2026-12');
    expect(dayKeyOf(spentAt, BAKU)).toBe('2026-12-01');
  });

  it('decides "today" in the user timezone, not UTC', () => {
    // 00:30 Baku on 1 Dec = 20:30 UTC on 30 Nov. "Today" for the user is 1 Dec.
    const justAfterMidnight = new Date('2026-11-30T20:30:00Z');
    expect(resolveSpentAt('2026-12-01', BAKU, justAfterMidnight).toISOString()).toBe(
      justAfterMidnight.toISOString(),
    );
    // 30 Nov is "yesterday" there → 00:00 Baku
    expect(resolveSpentAt('2026-11-30', BAKU, justAfterMidnight).toISOString()).toBe(
      '2026-11-29T20:00:00.000Z',
    );
  });

  it('works for zones far from UTC', () => {
    const spentAt = resolveSpentAt('2026-06-15', 'Pacific/Auckland', now);
    expect(dayKeyOf(spentAt, 'Pacific/Auckland')).toBe('2026-06-15');
    expect(dayKeyOf(spentAt, 'America/Los_Angeles')).not.toBe(undefined);
  });

  it('rejects invalid dates', () => {
    expect(() => resolveSpentAt('2026-02-30', BAKU, now)).toThrow(RangeError);
    expect(() => resolveSpentAt('10.12.2026', BAKU, now)).toThrow(RangeError);
  });
});

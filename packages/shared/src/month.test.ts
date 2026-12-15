import { describe, expect, it } from 'vitest';
import {
  currentMonthKey,
  dayKeyOf,
  daysInMonth,
  isMonthKey,
  monthKeyOf,
  monthRange,
  shiftMonth,
} from './month';

const BAKU = 'Asia/Baku'; // UTC+4, no DST

describe('monthKeyOf in Asia/Baku', () => {
  it('23:59 Baku on the last day stays in the old month', () => {
    // 2026-11-30 23:59 Baku = 2026-11-30 19:59 UTC
    expect(monthKeyOf(new Date('2026-11-30T19:59:00Z'), BAKU)).toBe('2026-11');
  });

  it('00:01 Baku on the 1st belongs to the new month (even though UTC is still the old month)', () => {
    // 2026-12-01 00:01 Baku = 2026-11-30 20:01 UTC
    const instant = new Date('2026-11-30T20:01:00Z');
    expect(instant.getUTCMonth()).toBe(10); // November in UTC
    expect(monthKeyOf(instant, BAKU)).toBe('2026-12');
  });

  it('00:30 Baku on the 1st belongs to the new month', () => {
    expect(monthKeyOf(new Date('2026-11-30T20:30:00Z'), BAKU)).toBe('2026-12');
  });

  it('handles the year boundary', () => {
    expect(monthKeyOf(new Date('2026-12-31T19:59:00Z'), BAKU)).toBe('2026-12');
    expect(monthKeyOf(new Date('2026-12-31T20:01:00Z'), BAKU)).toBe('2027-01');
  });
});

describe('monthRange', () => {
  it('returns Baku-midnight boundaries as UTC instants', () => {
    const { start, end } = monthRange('2026-12', BAKU);
    expect(start.toISOString()).toBe('2026-11-30T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T20:00:00.000Z');
  });

  it('includes 00:01 on the 1st and excludes 23:59 of the previous month', () => {
    const { start, end } = monthRange('2026-12', BAKU);
    const inRange = (d: Date) => d >= start && d < end;
    expect(inRange(new Date('2026-11-30T20:01:00Z'))).toBe(true); // 01 Dec 00:01 Baku
    expect(inRange(new Date('2026-11-30T19:59:00Z'))).toBe(false); // 30 Nov 23:59 Baku
    expect(inRange(new Date('2026-12-31T19:59:00Z'))).toBe(true); // 31 Dec 23:59 Baku
    expect(inRange(new Date('2026-12-31T20:01:00Z'))).toBe(false); // 01 Jan 00:01 Baku
  });

  it('handles DST timezones correctly', () => {
    // Europe/Berlin is UTC+2 in summer: April starts at 2026-03-31T22:00Z
    const { start } = monthRange('2026-04', 'Europe/Berlin');
    expect(start.toISOString()).toBe('2026-03-31T22:00:00.000Z');
  });
});

describe('dayKeyOf', () => {
  it('uses the local calendar day', () => {
    expect(dayKeyOf(new Date('2026-11-30T20:01:00Z'), BAKU)).toBe('2026-12-01');
    expect(dayKeyOf(new Date('2026-11-30T19:59:00Z'), BAKU)).toBe('2026-11-30');
  });
});

describe('month key helpers', () => {
  it('validates keys', () => {
    expect(isMonthKey('2026-12')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-1')).toBe(false);
    expect(isMonthKey('26-01')).toBe(false);
  });

  it('shifts across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-06', -18)).toBe('2024-12');
  });

  it('knows days in month, including leap years', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-12')).toBe(31);
  });

  it('computes the current month in the given timezone', () => {
    expect(currentMonthKey(BAKU, new Date('2026-11-30T20:30:00Z'))).toBe('2026-12');
  });
});

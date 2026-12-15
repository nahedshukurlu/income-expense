import { describe, expect, it } from 'vitest';
import {
  computeChangePercent,
  computeDailyAverage,
  computePercent,
  daysElapsedInMonth,
} from './stats';

const BAKU = 'Asia/Baku';
// 10 Dec 2026, 09:15 Baku
const now = new Date('2026-12-10T05:15:00Z');

describe('daysElapsedInMonth', () => {
  it('counts days so far (including today) for the current month', () => {
    expect(daysElapsedInMonth('2026-12', BAKU, now)).toBe(10);
  });
  it('counts all days for a past month', () => {
    expect(daysElapsedInMonth('2026-11', BAKU, now)).toBe(30);
    expect(daysElapsedInMonth('2026-02', BAKU, now)).toBe(28);
  });
  it('returns 0 for a future month', () => {
    expect(daysElapsedInMonth('2027-01', BAKU, now)).toBe(0);
  });
  it('uses the user timezone to decide the current day', () => {
    // 00:30 Baku on 1 Dec: December has 1 elapsed day even though UTC is still November.
    expect(daysElapsedInMonth('2026-12', BAKU, new Date('2026-11-30T20:30:00Z'))).toBe(1);
  });
});

describe('computeDailyAverage', () => {
  it('divides by elapsed days in the current month', () => {
    expect(computeDailyAverage(100_000, '2026-12', BAKU, now)).toBe(10_000); // 1000 ₼ / 10 days
  });
  it('divides by all days for a past month', () => {
    expect(computeDailyAverage(90_000, '2026-11', BAKU, now)).toBe(3_000); // 900 ₼ / 30
  });
  it('rounds to the nearest qəpik', () => {
    expect(computeDailyAverage(100, '2026-11', BAKU, now)).toBe(3); // 3.33 → 3
    expect(computeDailyAverage(200, '2026-11', BAKU, now)).toBe(7); // 6.67 → 7
  });
  it('is 0 for an empty or future month', () => {
    expect(computeDailyAverage(0, '2026-12', BAKU, now)).toBe(0);
    expect(computeDailyAverage(5000, '2027-03', BAKU, now)).toBe(0);
  });
});

describe('computeChangePercent', () => {
  it('is null when the previous month total was 0', () => {
    expect(computeChangePercent(12_345, 0)).toBeNull();
    expect(computeChangePercent(0, 0)).toBeNull();
  });
  it('computes increases and decreases with 1 decimal', () => {
    expect(computeChangePercent(150_00, 100_00)).toBe(50);
    expect(computeChangePercent(50_00, 100_00)).toBe(-50);
    expect(computeChangePercent(100_00, 300_00)).toBe(-66.7);
    expect(computeChangePercent(0, 100_00)).toBe(-100);
  });
  it('is 0 when unchanged', () => {
    expect(computeChangePercent(100, 100)).toBe(0);
  });
});

describe('computePercent', () => {
  it('computes shares with 1 decimal', () => {
    expect(computePercent(1, 3)).toBe(33.3);
    expect(computePercent(2, 3)).toBe(66.7);
    expect(computePercent(50, 200)).toBe(25);
  });
  it('is 0 when total is 0', () => {
    expect(computePercent(0, 0)).toBe(0);
  });
  it('shares of a breakdown add up to ~100', () => {
    const parts = [12_345, 6_789, 1_011, 99];
    const total = parts.reduce((a, b) => a + b, 0);
    const sum = parts.map((p) => computePercent(p, total)).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.2);
  });
});

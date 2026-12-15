import { describe, expect, it } from 'vitest';
import {
  computeNet,
  computeRemainingAfterEssential,
  computeSavingsRate,
  effectiveIsEssential,
} from './stats';

describe('net and savings rate', () => {
  it('net = income − expenses', () => {
    expect(computeNet(300_000, 230_000)).toBe(70_000);
    expect(computeNet(0, 0)).toBe(0);
  });

  it('savings rate is net ÷ income × 100, with 1 decimal', () => {
    expect(computeSavingsRate(computeNet(300_000, 231_000), 300_000)).toBe(23);
    expect(computeSavingsRate(10_000, 30_000)).toBe(33.3);
    expect(computeSavingsRate(300_000, 300_000)).toBe(100);
  });

  it('is null when there is no income (even with expenses)', () => {
    expect(computeSavingsRate(computeNet(0, 5_000), 0)).toBeNull();
    expect(computeSavingsRate(0, 0)).toBeNull();
  });

  it('is negative for a deficit', () => {
    const net = computeNet(200_000, 250_000);
    expect(net).toBe(-50_000);
    expect(computeSavingsRate(net, 200_000)).toBe(-25);
  });
});

describe('effective essential flag', () => {
  it('uses the category value when the transaction has no override', () => {
    expect(effectiveIsEssential(null, true)).toBe(true);
    expect(effectiveIsEssential(null, false)).toBe(false);
    expect(effectiveIsEssential(undefined, true)).toBe(true);
  });

  it('an override of true marks it essential in a non-essential category', () => {
    expect(effectiveIsEssential(true, false)).toBe(true);
  });

  it('an override of false marks it non-essential in an essential category', () => {
    expect(effectiveIsEssential(false, true)).toBe(false);
  });
});

describe('remaining after essential expenses', () => {
  it('is income − essential expenses', () => {
    expect(computeRemainingAfterEssential(340_000, 190_000)).toBe(150_000);
  });

  it('is negative when essentials exceed income, and −essential with no income', () => {
    expect(computeRemainingAfterEssential(100_000, 130_000)).toBe(-30_000);
    expect(computeRemainingAfterEssential(0, 115_000)).toBe(-115_000);
  });
});

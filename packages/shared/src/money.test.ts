import { describe, expect, it } from 'vitest';
import { formatMoney, minorToDecimalString, parseAmountToMinor } from './money';

const NBSP = '\u00A0';

describe('formatMoney', () => {
  it('formats with space thousands separator, decimal comma and ₼ suffix', () => {
    expect(formatMoney(123450)).toBe(`1${NBSP}234,50${NBSP}₼`);
  });

  it('formats small and zero amounts with two decimals', () => {
    expect(formatMoney(0)).toBe(`0,00${NBSP}₼`);
    expect(formatMoney(5)).toBe(`0,05${NBSP}₼`);
    expect(formatMoney(100)).toBe(`1,00${NBSP}₼`);
  });

  it('formats millions and negatives', () => {
    expect(formatMoney(123456789)).toBe(`1${NBSP}234${NBSP}567,89${NBSP}₼`);
    expect(formatMoney(-123450)).toBe(`-1${NBSP}234,50${NBSP}₼`);
  });

  it('does not suffer from floating point errors', () => {
    // 0.1 + 0.2 style issues: 1005 qəpik must be exactly 10,05
    expect(formatMoney(1005)).toBe(`10,05${NBSP}₼`);
    expect(formatMoney(29)).toBe(`0,29${NBSP}₼`);
  });

  it('rejects non-integer minor amounts', () => {
    expect(() => formatMoney(12.5)).toThrow(RangeError);
  });
});

describe('minorToDecimalString', () => {
  it('converts exactly', () => {
    expect(minorToDecimalString(123450)).toBe('1234.50');
    expect(minorToDecimalString(-7)).toBe('-0.07');
  });
});

describe('parseAmountToMinor', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['0,99', 99],
    ['1 234,56', 123456],
    ['1\u00A0234.5', 123450],
    ['7.', 700],
  ])('parses %s → %i', (input, expected) => {
    expect(parseAmountToMinor(input)).toBe(expected);
  });

  it.each(['', 'abc', '0', '0,00', '-5', '1,234,56', '12.345', '1e3', '10000000,01'])(
    'rejects %s',
    (input) => {
      expect(parseAmountToMinor(input)).toBeNull();
    },
  );
});

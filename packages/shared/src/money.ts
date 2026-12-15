import { DEFAULT_CURRENCY, MAX_AMOUNT_MINOR } from './constants';

const NBSP = '\u00A0';
const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter(currency: string): Intl.NumberFormat {
  let f = formatters.get(currency);
  if (!f) {
    f = new Intl.NumberFormat('az-AZ', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(currency, f);
  }
  return f;
}

/** Converts integer minor units to an exact decimal string, e.g. 123450 → "1234.50". */
export function minorToDecimalString(minor: number): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`Invalid minor amount: ${minor}`);
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const major = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  return `${sign}${major}.${fraction}`;
}

/**
 * Formats minor units (qəpik) for display: 123450 → "1 234,50 ₼".
 * Uses az-AZ locale rules (decimal comma, symbol after the number) but a
 * non-breaking space as the thousands separator, per the product spec.
 * Never goes through floating point.
 */
export function formatMoney(minor: number, currency: string = DEFAULT_CURRENCY): string {
  const decimal = minorToDecimalString(minor) as `${number}`;
  return getFormatter(currency)
    .formatToParts(decimal)
    .map((p) => (p.type === 'group' ? NBSP : p.value))
    .join('');
}

/**
 * Parses user input like "12", "12,5", "1 234.50" into minor units.
 * Returns null for anything that isn't a positive amount with at most 2 decimals
 * or exceeds MAX_AMOUNT_MINOR.
 */
export function parseAmountToMinor(input: string): number | null {
  const normalized = input.replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(normalized);
  if (!match) return null;
  const [, majorStr = '', fracStr = ''] = match;
  if (majorStr.length > 9) return null;
  const minor = Number(majorStr) * 100 + Number(fracStr.padEnd(2, '0'));
  if (minor <= 0 || minor > MAX_AMOUNT_MINOR) return null;
  return minor;
}

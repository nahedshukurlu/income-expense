import { afterEach, describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@expense/shared';
import { ApiError, errorMessage } from '../api';
import { dateFieldLabel, dayLabel, monthLabel, monthNames } from '../dates';
import { az } from './az';
import { en } from './en';
import { ru } from './ru';
import { DEFAULT_LOCALE, getT, setRenderedLocale, type Locale } from './index';

/** Every key path with the kind of value: "home.savingsRate: function/1". */
function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'function') return [`${path}: function/${value.length}`];
  if (typeof value === 'string') return [`${path}: string`];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    shape(v, path ? `${path}.${k}` : k),
  );
}

afterEach(() => setRenderedLocale(DEFAULT_LOCALE));

describe('dictionaries', () => {
  it('Azerbaijani is the default', () => {
    expect(DEFAULT_LOCALE).toBe('az');
    expect(getT()).toBe(az);
  });

  it.each([
    ['en', en],
    ['ru', ru],
  ])('%s has exactly the same keys and functions as az', (_, messages) => {
    expect(shape(messages)).toEqual(shape(az));
  });

  it.each([
    ['az', az],
    ['en', en],
    ['ru', ru],
  ])('%s has no empty strings and a message for every API error code', (_, messages) => {
    const empty = shape(messages).filter((line) => line.endsWith(': string'));
    for (const line of empty) {
      const path = line.replace(/: string$/, '').split('.');
      const text = path.reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], messages);
      expect(text, line).not.toBe('');
    }
    for (const code of ERROR_CODES) expect(messages.apiErrors[code], code).toBeTruthy();
  });

  it('Russian plural forms', () => {
    expect(ru.home.expenseCount(1)).toBe('1 расход');
    expect(ru.home.expenseCount(3)).toBe('3 расхода');
    expect(ru.home.expenseCount(11)).toBe('11 расходов');
    expect(ru.home.expenseCount(22)).toBe('22 расхода');
    expect(en.home.expenseCount(1)).toBe('1 expense');
  });
});

describe('dates follow the language', () => {
  const BAKU = 'Asia/Baku';
  const now = new Date('2026-12-10T05:15:00Z'); // Thursday 10 Dec, Baku

  const cases: [Locale, string, string, string, string][] = [
    ['az', 'Dekabr 2026', 'Bu gün', '8 dekabr, çərşənbə axşamı', 'Dünən, 9 dekabr'],
    ['en', 'December 2026', 'Today', 'Tuesday, December 8', 'Yesterday, December 9'],
    ['ru', 'Декабрь 2026', 'Сегодня', '8 декабря, вторник', 'Вчера, 9 декабря'],
  ];

  it.each(cases)('%s', (locale, month, today, older, field) => {
    setRenderedLocale(locale);
    expect(monthLabel('2026-12')).toBe(month);
    expect(dayLabel('2026-12-10', BAKU, now)).toBe(today);
    expect(dayLabel('2026-12-08', BAKU, now)).toBe(older);
    expect(dateFieldLabel('2026-12-09', BAKU, now)).toBe(field);
    expect(monthNames()).toHaveLength(12);
  });
});

describe('error messages', () => {
  const err = new ApiError(400, 'EMAIL_TAKEN', 'Bu e-poçtla artıq hesab var (server).');

  it("Azerbaijani shows the server's own message", () => {
    expect(errorMessage(err)).toBe('Bu e-poçtla artıq hesab var (server).');
  });

  it('other languages show the message for the error code', () => {
    setRenderedLocale('en');
    expect(errorMessage(err)).toBe(en.apiErrors.EMAIL_TAKEN);
    setRenderedLocale('ru');
    expect(errorMessage(err)).toBe(ru.apiErrors.EMAIL_TAKEN);
    expect(errorMessage(new Error('boom'))).toBe(ru.errors.generic);
  });
});

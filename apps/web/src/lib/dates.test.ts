import { describe, expect, it } from 'vitest';
import { dayKeyOf, resolveSpentAt } from '@expense/shared';
import {
  dateFieldLabel,
  dateKeyToZonedDate,
  dayLabel,
  monthLabel,
  monthShortLabel,
  timeLabel,
} from './dates';

const BAKU = 'Asia/Baku';
const now = new Date('2026-12-10T05:15:00Z'); // 10 Dec 09:15 Baku

describe('Azerbaijani date labels', () => {
  it('formats month headers', () => {
    expect(monthLabel('2026-12')).toBe('Dekabr 2026');
    expect(monthLabel('2027-01')).toBe('Yanvar 2027');
    expect(monthShortLabel('2026-08')).toMatch(/^Avq/);
  });

  it('labels today, yesterday and older days in the user timezone', () => {
    expect(dayLabel('2026-12-10', BAKU, now)).toBe('Bu gün');
    expect(dayLabel('2026-12-09', BAKU, now)).toBe('Dünən');
    expect(dayLabel('2026-12-08', BAKU, now)).toBe('8 dekabr, çərşənbə axşamı');
    expect(dayLabel('2025-06-01', BAKU, now)).toMatch(/2025/);
  });

  it('formats times in the user timezone', () => {
    expect(timeLabel('2026-11-30T20:01:00Z', BAKU)).toBe('00:01');
  });
});

describe('date field', () => {
  it('shows today/yesterday with the date, and the year only for other years', () => {
    expect(dateFieldLabel('2026-12-10', BAKU, now)).toBe('Bu gün, 10 dekabr');
    expect(dateFieldLabel('2026-12-09', BAKU, now)).toBe('Dünən, 9 dekabr');
    expect(dateFieldLabel('2026-11-05', BAKU, now)).toBe('5 noyabr');
    expect(dateFieldLabel('2025-11-05', BAKU, now)).toBe('5 noyabr 2025');
  });

  it('uses the user timezone for "today" (00:30 in Baku is still the previous day in UTC)', () => {
    const justAfterMidnight = new Date('2026-12-09T20:30:00Z'); // 10 Dec 00:30 Baku
    expect(dateFieldLabel('2026-12-10', BAKU, justAfterMidnight)).toBe('Bu gün, 10 dekabr');
  });

  it('a past day picked in the calendar maps back to its key and is stored at 00:00', () => {
    const picked = dateKeyToZonedDate('2026-10-05', BAKU); // what the calendar hands back
    const key = dayKeyOf(picked, BAKU);
    expect(key).toBe('2026-10-05');
    expect(resolveSpentAt(key, BAKU, now).toISOString()).toBe('2026-10-04T20:00:00.000Z');
  });
});

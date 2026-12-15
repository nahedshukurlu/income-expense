'use client';

import { parseMonthKey, toMonthKey } from '@expense/shared';
import { monthNames } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const MONTHS = monthNames();
const selectClass =
  'h-11 min-w-0 rounded-md border border-input bg-background px-3 text-base aria-invalid:border-destructive md:text-sm';

interface MonthFieldProps {
  id: string;
  /** "YYYY-MM", or null for "no month" (only with `allowEmpty`). */
  value: string | null;
  onChange: (month: string | null) => void;
  /** Years offered: [from, to]. */
  years: [number, number];
  /** Adds an empty choice ("Davam edir") to the month list. */
  allowEmpty?: boolean;
  /** Month used when switching from empty to a month. */
  fallback?: string;
  invalid?: boolean;
  describedBy?: string;
  /** Accessible names of the two selects. */
  label: string;
}

/**
 * Month + year picker (not a calendar): two native selects, which phones show as their
 * own wheel pickers.
 */
export function MonthField({
  id,
  value,
  onChange,
  years,
  allowEmpty,
  fallback,
  invalid,
  describedBy,
  label,
}: MonthFieldProps) {
  const t = useT();
  const parsed = value ? parseMonthKey(value) : null;
  const yearList = Array.from({ length: years[1] - years[0] + 1 }, (_, i) => years[0] + i);
  if (parsed && !yearList.includes(parsed.year)) yearList.push(parsed.year);
  yearList.sort((a, b) => a - b);

  const setMonth = (raw: string) => {
    if (raw === '') return onChange(null);
    const month = Number(raw);
    const year = parsed?.year ?? parseMonthKey(fallback ?? toMonthKey(years[0], 1)).year;
    onChange(toMonthKey(year, month));
  };

  return (
    <div className="grid grid-cols-[1fr_auto] gap-2">
      <select
        id={id}
        aria-label={`${label}: ay`}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={parsed ? String(parsed.month) : ''}
        onChange={(e) => setMonth(e.target.value)}
        className={selectClass}
      >
        {allowEmpty && <option value="">{t.transaction.noEnd}</option>}
        {MONTHS.map((name, i) => (
          <option key={name} value={String(i + 1)}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label={`${label}: il`}
        aria-invalid={invalid}
        disabled={!parsed}
        value={parsed ? String(parsed.year) : ''}
        onChange={(e) => parsed && onChange(toMonthKey(Number(e.target.value), parsed.month))}
        className={cn(selectClass, 'w-28', !parsed && 'opacity-50')}
      >
        {!parsed && <option value="">—</option>}
        {yearList.map((y) => (
          <option key={y} value={String(y)}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

'use client';

import { format } from 'date-fns';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { dayKeyOf, todayKey } from '@expense/shared';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerNested,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { dateFieldLabel, dateKeyToZonedDate, yesterdayKey } from '@/lib/dates';
import { useLocale, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** How far back the year dropdown goes. */
const YEARS_BACK = 10;

interface DateFieldProps {
  id: string;
  /** Selected day, "YYYY-MM-DD" in the user's timezone. */
  value: string;
  onChange: (dateKey: string) => void;
  timeZone: string;
  invalid?: boolean;
  describedBy?: string;
}

/**
 * The expense form's date field: shows "Bu gün, 10 dekabr" and opens a calendar.
 * On phones the calendar is a drawer nested in the expense sheet (a popover there would be
 * clipped and fight the sheet's scroll/focus); from 768px up it is a popover.
 */
export function DateField({ id, value, onChange, timeZone, invalid, describedBy }: DateFieldProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  useBackToClose(open, () => setOpen(false));

  const pick = (dateKey: string) => {
    onChange(dateKey);
    setOpen(false);
  };

  const label = dateFieldLabel(value, timeZone);
  const trigger = (
    <button
      type="button"
      id={id}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      aria-label={t.transaction.changeDate(label)}
      onClick={() => setOpen(true)}
      className={cn(
        'flex h-11 w-full items-center gap-3 rounded-lg border border-input bg-transparent px-3 text-left text-base transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30',
      )}
    >
      <CalendarDays className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex-1 truncate">{label}</span>
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );

  const picker = <DatePicker value={value} timeZone={timeZone} onPick={pick} />;

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto p-3"
          aria-label={t.transaction.calendarTitle}
          // Let the calendar focus the selected day instead of the first chip.
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {picker}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <>
      {trigger}
      <DrawerNested open={open} onOpenChange={setOpen} repositionInputs={false}>
        <DrawerContent
          className="mx-auto w-full max-w-lg"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <DrawerHeader className="pb-1 text-left">
            <DrawerTitle className="text-lg">{t.transaction.calendarTitle}</DrawerTitle>
            <DrawerDescription className="sr-only">
              {t.transaction.calendarDescription}
            </DrawerDescription>
          </DrawerHeader>
          <div className="pb-safe overflow-y-auto px-4 pb-4">{picker}</div>
        </DrawerContent>
      </DrawerNested>
    </>
  );
}

function DatePicker({
  value,
  timeZone,
  onPick,
}: {
  value: string;
  timeZone: string;
  onPick: (dateKey: string) => void;
}) {
  const t = useT();
  const { format: localeFormat } = useLocale();
  const today = todayKey(timeZone);
  const yesterday = yesterdayKey(timeZone);
  const selected = dateKeyToZonedDate(value, timeZone);
  const todayDate = dateKeyToZonedDate(today, timeZone);
  const startMonth = dateKeyToZonedDate(
    `${Number(today.slice(0, 4)) - YEARS_BACK}-01-01`,
    timeZone,
  );

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full gap-2">
        {[
          { key: today, label: t.transaction.today },
          { key: yesterday, label: t.transaction.yesterday },
        ].map((chip) => (
          <Button
            key={chip.key}
            type="button"
            variant={value === chip.key ? 'default' : 'outline'}
            className="h-11 flex-1 rounded-full"
            aria-pressed={value === chip.key}
            onClick={() => onPick(chip.key)}
          >
            {chip.label}
          </Button>
        ))}
      </div>
      <Calendar
        mode="single"
        required
        autoFocus
        selected={selected}
        onSelect={(date) => onPick(dayKeyOf(date, timeZone))}
        defaultMonth={selected}
        timeZone={timeZone}
        locale={localeFormat.dayPicker}
        weekStartsOn={1}
        disabled={{ after: todayDate }}
        startMonth={startMonth}
        endMonth={todayDate}
        captionLayout="dropdown"
        formatters={{
          formatMonthDropdown: (date) =>
            capitalize(format(date, 'LLLL', { locale: localeFormat.dateFns }), localeFormat.tag),
        }}
        // 44px day cells: comfortable tap targets on phones.
        className="p-0 [--cell-size:--spacing(11)]"
        classNames={{
          today:
            'rounded-(--cell-radius) bg-muted font-semibold text-foreground ring-1 ring-primary/60 ring-inset data-[selected=true]:ring-0',
        }}
      />
    </div>
  );
}

const capitalize = (s: string, tag: string) => s.charAt(0).toLocaleUpperCase(tag) + s.slice(1);

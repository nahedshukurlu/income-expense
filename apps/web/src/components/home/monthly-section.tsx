'use client';

import { ChevronDown, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { formatMoney, type MonthlyItemInMonth } from '@expense/shared';
import { MonthlyItemActions, MonthlyItemRow } from '@/components/monthly/monthly-actions';
import { ErrorState } from '@/components/common/states';
import { useTransactionSheet } from '@/components/transaction/transaction-sheet';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useT } from '@/lib/i18n';
import { useCategoryMap, useMonthlyItemsForMonth } from '@/lib/queries';
import { cn } from '@/lib/utils';

/** Whether the section is open is remembered on this device (closed by default). */
const OPEN_STORAGE = 'home-monthly-open';

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_STORAGE) === '1';
  } catch {
    return false;
  }
}

/**
 * "Aylıq gəlir və sabit xərclər" on the home screen, as a collapsible section so the
 * daily history stays near the top. Closed, it is one row with the month's totals; open,
 * it lists the month-based items (skipped ones greyed out), each opening an action sheet.
 */
export function MonthlySection({ month }: { month: string }) {
  const t = useT();
  const query = useMonthlyItemsForMonth(month);
  const categories = useCategoryMap();
  const sheet = useTransactionSheet();
  const [selected, setSelected] = useState<MonthlyItemInMonth | null>(null);
  // The home screen renders only on the client (behind the auth guard).
  const [open, setOpen] = useState(readOpen);
  const panelId = useId();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(OPEN_STORAGE, next ? '1' : '0');
    } catch {
      // not remembered; nothing else to do
    }
  };

  if (query.isPending) return <Skeleton className="h-16 w-full rounded-2xl" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const items = query.data;
  const income = items.filter((i) => i.type === 'INCOME');
  const fixed = items.filter((i) => i.type === 'EXPENSE');
  const counted = (list: MonthlyItemInMonth[]) =>
    list.filter((i) => !i.isSkipped).reduce((sum, i) => sum + i.amountMinor, 0);
  const hasIncome = income.some((i) => !i.isSkipped);

  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{t.home.monthlyTitle}</span>
            <span
              className={cn(
                'tabular block truncate text-xs',
                hasIncome ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400',
              )}
            >
              {hasIncome
                ? t.home.monthlySummary(formatMoney(counted(income)), formatMoney(counted(fixed)))
                : t.home.noIncomeTitle}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'size-5 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
      </h2>

      {open && (
        <div id={panelId} className="space-y-2 border-t p-2">
          {!hasIncome && (
            <div className="flex items-center gap-3 rounded-xl border border-dashed p-3">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t.home.noIncomeText}</p>
              <Button
                className="h-11 shrink-0 bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-500 dark:text-emerald-950"
                onClick={() => sheet.openNew({ type: 'INCOME', month })}
              >
                <Plus className="size-4" aria-hidden />
                {t.home.addIncome}
              </Button>
            </div>
          )}

          {items.length > 0 && (
            <ul className="divide-y overflow-hidden rounded-xl border">
              {[...income, ...fixed].map((item) => (
                <li key={item.id}>
                  <MonthlyItemRow
                    item={item}
                    category={categories.get(item.categoryId)}
                    amountMinor={item.amountMinor}
                    skipped={item.isSkipped}
                    overridden={item.isOverridden}
                    onClick={() => setSelected(item)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <MonthlyItemActions item={selected} onClose={() => setSelected(null)} />
    </section>
  );
}

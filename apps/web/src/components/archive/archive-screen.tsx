'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { formatMoney, type MonthSummary } from '@expense/shared';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { monthLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { useMonths } from '@/lib/queries';
import { cn } from '@/lib/utils';

export function ArchiveScreen() {
  const t = useT();
  usePageTitle(t.archive.title);
  const months = useMonths();

  return (
    <>
      <PageHeader title={t.archive.title} subtitle={t.archive.subtitle} />
      {months.isPending ? (
        <div className="space-y-2" aria-busy="true" aria-label={t.app.loading}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : months.isError ? (
        <ErrorState error={months.error} onRetry={() => void months.refetch()} />
      ) : months.data.length === 0 ? (
        <EmptyState emoji="🗂️" title={t.archive.emptyTitle} text={t.archive.emptyText} />
      ) : (
        <ArchiveList items={months.data} />
      )}
    </>
  );
}

function ArchiveList({ items }: { items: MonthSummary[] }) {
  const t = useT();
  const max = Math.max(...items.flatMap((m) => [m.incomeTotal, m.expenseTotal]), 1);
  // Group months by year for readability.
  const years = [...new Set(items.map((m) => m.month.slice(0, 4)))];
  const width = (v: number) => `${v === 0 ? 0 : Math.max((v / max) * 100, 2)}%`;

  return (
    <div className="space-y-6">
      {years.map((year) => (
        <section key={year} aria-labelledby={`year-${year}`}>
          <h2 id={`year-${year}`} className="mb-2 px-1 text-sm font-semibold text-muted-foreground">
            {year}
          </h2>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {items
              .filter((m) => m.month.startsWith(year))
              .map((m) => {
                const label = monthLabel(m.month);
                const deficit = m.net < 0;
                return (
                  <li key={m.month}>
                    <Link
                      href={`/?ay=${m.month}`}
                      aria-label={`${t.archive.openMonth(label)}. ${t.archive.monthSummary(
                        label,
                        formatMoney(m.incomeTotal),
                        formatMoney(m.expenseTotal),
                        formatMoney(m.net),
                      )}`}
                      className="flex min-h-[72px] items-center gap-3 px-4 py-3 hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-medium">{label}</span>
                          <span
                            className={cn(
                              'tabular rounded-full px-2.5 py-0.5 text-xs font-semibold',
                              deficit
                                ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
                                : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
                            )}
                          >
                            {deficit ? t.home.deficit : t.home.savings} {m.net > 0 ? '+' : ''}
                            {formatMoney(m.net)}
                          </span>
                        </span>
                        <span className="mt-2 grid grid-cols-[3.5rem_1fr_auto] items-center gap-x-2 gap-y-1 text-xs">
                          <span className="text-muted-foreground">{t.home.income}</span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                            <span
                              className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                              style={{ width: width(m.incomeTotal) }}
                            />
                          </span>
                          <span className="tabular text-right">{formatMoney(m.incomeTotal)}</span>
                          <span className="text-muted-foreground">{t.home.expense}</span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                            <span
                              className="block h-full rounded-full bg-red-500 dark:bg-red-400"
                              style={{ width: width(m.expenseTotal) }}
                            />
                          </span>
                          <span className="tabular text-right">{formatMoney(m.expenseTotal)}</span>
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

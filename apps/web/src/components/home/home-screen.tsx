'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  List,
  PieChart,
  Plus,
  TrendingUp,
  X,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import {
  computePercent,
  currentMonthKey,
  formatMoney,
  isMonthKey,
  shiftMonth,
  type MonthStats,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { Segmented } from '@/components/common/segmented';
import { ErrorState } from '@/components/common/states';
import { useTransactionSheet } from '@/components/transaction/transaction-sheet';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { monthLabel } from '@/lib/dates';
import { getLocaleFormat, useT } from '@/lib/i18n';
import { useCategoryMap, useMonthStats, useUser, type EssentialFilter } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { ChartView } from './chart-view';
import { MonthlySection } from './monthly-section';
import { TransactionList } from './transaction-list';

type View = 'list' | 'chart';
const pct = (n: number) => `${Math.abs(n).toLocaleString(getLocaleFormat().tag)}%`;
const LONG_PRESS_MS = 500;

export function HomeScreen() {
  const t = useT().home;
  usePageTitle();
  const { timezone } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const categories = useCategoryMap();

  const current = currentMonthKey(timezone);
  const requested = searchParams.get('ay');
  const month = requested && isMonthKey(requested) && requested <= current ? requested : current;

  const [view, setView] = useState<View>('list');
  const [essential, setEssential] = useState<EssentialFilter>('all');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const essentialFilter = essential;
  const stats = useMonthStats(month, essentialFilter);

  const goTo = (m: string) => {
    router.replace(m === current ? pathname : `${pathname}?ay=${m}`, { scroll: false });
  };

  const filterCategory = categoryId ? categories.get(categoryId) : undefined;

  return (
    <>
      {/* Month switcher */}
      <header className="sticky top-0 z-20 -mx-4 bg-background/95 px-4 pt-3 pb-2 backdrop-blur supports-backdrop-filter:bg-background/80">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={t.previousMonth}
            onClick={() => goTo(shiftMonth(month, -1))}
          >
            <ChevronLeft className="size-6" aria-hidden />
          </Button>
          <div className="flex flex-col items-center">
            <h1 className="text-lg font-bold" aria-live="polite">
              {monthLabel(month)}
            </h1>
            {month !== current && (
              <button
                type="button"
                onClick={() => goTo(current)}
                className="min-h-6 text-xs font-medium text-primary underline-offset-2 hover:underline"
              >
                {t.currentMonth}
              </button>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={t.nextMonth}
            disabled={month >= current}
            onClick={() => goTo(shiftMonth(month, 1))}
          >
            <ChevronRight className="size-6" aria-hidden />
          </Button>
        </div>
      </header>

      <div className="space-y-3 pt-2">
        {stats.isPending ? (
          <Skeleton className="h-64 w-full rounded-2xl" />
        ) : stats.isError ? (
          <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
        ) : essentialFilter === 'all' ? (
          <SummaryCard stats={stats.data} />
        ) : (
          <FilteredSummaryCard stats={stats.data} filter={essentialFilter} />
        )}

        <Segmented
          label={t.viewToggle}
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: t.viewList, icon: List },
            { value: 'chart', label: t.viewChart, icon: PieChart },
          ]}
        />

        {/* Month-based income and fixed expenses, above the daily list */}
        {view === 'list' && <MonthlySection month={month} />}

        {/* Filter (narrows every expense figure and chart) */}
        <Segmented
          label={t.essentialFilter}
          size="sm"
          value={essential}
          onChange={setEssential}
          options={[
            { value: 'all', label: t.essentialAll },
            { value: 'essential', label: t.essentialOnly },
            { value: 'other', label: t.essentialOther },
          ]}
        />

        {view === 'list' && filterCategory && (
          <div className="flex items-center gap-2 rounded-xl border bg-card py-1 pr-1 pl-3 text-sm">
            <span className="text-muted-foreground">{t.filteredBy}</span>
            <CategoryAvatar avatar={filterCategory.avatar} color={filterCategory.color} size="sm" />
            <span className="flex-1 truncate font-medium">{filterCategory.name}</span>
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={t.clearFilter}
              onClick={() => setCategoryId(null)}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        )}

        {view === 'list' ? (
          <section aria-labelledby="daily-title" className="space-y-2">
            <h2 id="daily-title" className="px-1 text-sm font-semibold text-muted-foreground">
              {t.dailyTitle}
            </h2>
            <TransactionList
              filter={{ month, categoryId, essential: essentialFilter }}
              stats={stats.data}
            />
          </section>
        ) : stats.data ? (
          <ChartView
            stats={stats.data}
            essential={essentialFilter}
            onSelectCategory={(id) => {
              setCategoryId(id);
              setView('list');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : null}
      </div>

      <AddButtons month={month} />
    </>
  );
}

/** Floating "+" (expense; long-press → income) and a small green income button above it. */
function AddButtons({ month }: { month: string }) {
  const t = useT().home;
  const sheet = useTransactionSheet();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const longPressed = useRef(false);

  const cancel = () => clearTimeout(timer.current);
  const position = 'fixed right-[max(1rem,calc(50vw-21rem+1rem))] z-30';

  return (
    <>
      <Button
        onClick={() => sheet.openNew({ type: 'INCOME', month })}
        aria-label={t.addIncome}
        className={cn(
          position,
          'right-[max(1.5rem,calc(50vw-21rem+1.5rem))] bottom-[calc(9.75rem+env(safe-area-inset-bottom))] size-12 rounded-full bg-emerald-700 text-white shadow-lg hover:bg-emerald-800 dark:bg-emerald-500 dark:text-emerald-950',
        )}
      >
        <TrendingUp className="size-5" aria-hidden />
      </Button>
      <Button
        aria-label={t.addExpense}
        title={t.addHint}
        onPointerDown={() => {
          longPressed.current = false;
          timer.current = setTimeout(() => {
            longPressed.current = true;
            navigator.vibrate?.(15);
            sheet.openNew({ type: 'INCOME', month });
          }, LONG_PRESS_MS);
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (!longPressed.current) sheet.openNew({ type: 'EXPENSE', month });
          longPressed.current = false;
        }}
        className={cn(
          position,
          'bottom-[calc(5rem+env(safe-area-inset-bottom))] size-16 rounded-full shadow-lg select-none',
        )}
      >
        <Plus className="size-8" aria-hidden />
      </Button>
    </>
  );
}

function Money({ value, className }: { value: number; className?: string }) {
  return <span className={cn('tabular block truncate', className)}>{formatMoney(value)}</span>;
}

/** Gəlir / Xərc / Qənaət, savings rate, change vs last month, essential split. */
function SummaryCard({ stats }: { stats: MonthStats }) {
  const t = useT().home;
  const deficit = stats.net < 0;
  const netChange = stats.net - stats.previousMonthNet;
  const essentialPct = computePercent(stats.essentialTotal, stats.expenseTotal);
  const otherPct = computePercent(stats.otherTotal, stats.expenseTotal);

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm" aria-labelledby="summary-title">
      <h2 id="summary-title" className="sr-only">
        {t.summaryTitle}
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">{t.income}</dt>
          <dd>
            <Money
              value={stats.incomeTotal}
              className="text-base font-bold text-emerald-700 sm:text-lg dark:text-emerald-400"
            />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">{t.expense}</dt>
          <dd>
            <Money value={stats.expenseTotal} className="text-base font-bold sm:text-lg" />
            {/* Small split: fixed monthly vs day-level */}
            <span className="tabular mt-0.5 block text-[11px] leading-tight text-muted-foreground">
              <span className="block truncate">
                {t.fixedExpenses}: {formatMoney(stats.fixedExpenseTotal)}
              </span>
              <span className="block truncate">
                {t.dailyExpenses}: {formatMoney(stats.dailyExpenseTotal)}
              </span>
            </span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt
            className={cn(
              'text-xs font-medium',
              deficit ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground',
            )}
          >
            {deficit ? t.deficit : t.savings}
          </dt>
          <dd>
            <Money
              value={stats.net}
              className={cn(
                'text-base font-bold sm:text-lg',
                deficit
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400',
              )}
            />
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          {stats.savingsRate === null
            ? t.noIncome
            : deficit
              ? t.deficitRate(pct(stats.savingsRate))
              : t.savingsRate(pct(stats.savingsRate))}
        </span>
        <ChangeBadge
          // Saving more than last month is good (green).
          good={netChange > 0}
          bad={netChange < 0}
          label={
            netChange === 0
              ? t.netChangeSame
              : netChange > 0
                ? t.netChangeUp(formatMoney(netChange))
                : t.netChangeDown(formatMoney(-netChange))
          }
          direction={netChange === 0 ? 0 : netChange > 0 ? 1 : -1}
        />
      </div>

      {stats.expenseTotal > 0 && (
        <div className="mt-4 space-y-2 border-t pt-3">
          <SplitRow
            label={t.essentialExpenses}
            value={stats.essentialTotal}
            percent={essentialPct}
            barClass="bg-amber-500"
          />
          <SplitRow
            label={t.otherExpenses}
            value={stats.otherTotal}
            percent={otherPct}
            barClass="bg-sky-500"
          />
        </div>
      )}

      <div className="mt-3 flex items-baseline justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
        <span className="text-sm" title={t.remainingAfterEssentialHint}>
          {t.remainingAfterEssential}
        </span>
        <Money
          value={stats.remainingAfterEssential}
          className={cn(
            'shrink-0 text-sm font-semibold',
            stats.remainingAfterEssential < 0 && 'text-red-700 dark:text-red-400',
          )}
        />
      </div>
    </section>
  );
}

function SplitRow({
  label,
  value,
  percent,
  barClass,
}: {
  label: string;
  value: number;
  percent: number;
  barClass: string;
}) {
  const t = useT().home;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="tabular shrink-0">
          <span className="font-semibold">{formatMoney(value)}</span>{' '}
          <span className="text-xs text-muted-foreground">({t.ofExpenses(pct(percent))})</span>
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn('h-full rounded-full', barClass)} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** Summary when only essential (or only other) expenses are shown. */
function FilteredSummaryCard({
  stats,
  filter,
}: {
  stats: MonthStats;
  filter: Exclude<EssentialFilter, 'all'>;
}) {
  const t = useT().home;
  const change = stats.expenseChangePercent;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm" aria-labelledby="summary-title">
      <h2 id="summary-title" className="text-sm text-muted-foreground">
        {t.filteredTitle[filter]}
      </h2>
      <p className="tabular mt-1 text-3xl font-bold tracking-tight">
        {formatMoney(stats.expenseTotal)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{t.expenseCount(stats.expenseCount)}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        {change === null ? (
          <span className="text-xs text-muted-foreground">{t.changeNone}</span>
        ) : (
          <ChangeBadge
            // Spending more is bad (red), spending less is good (green).
            good={change < 0}
            bad={change > 0}
            direction={change === 0 ? 0 : change > 0 ? 1 : -1}
            label={
              change === 0
                ? t.changeSame
                : change > 0
                  ? t.changeUp(pct(change))
                  : t.changeDown(pct(change))
            }
          />
        )}
        <span className="text-xs">
          <span className="text-muted-foreground">{t.dailyAverage}: </span>
          <span className="tabular font-semibold">{formatMoney(stats.dailyAverage)}</span>
        </span>
      </div>
      {filter === 'essential' && (
        <div className="mt-3 flex items-baseline justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
          <span className="text-sm">{t.remainingAfterEssential}</span>
          <Money
            value={stats.remainingAfterEssential}
            className={cn(
              'shrink-0 text-sm font-semibold',
              stats.remainingAfterEssential < 0 && 'text-red-700 dark:text-red-400',
            )}
          />
        </div>
      )}
    </section>
  );
}

function ChangeBadge({
  good,
  bad,
  direction,
  label,
}: {
  good: boolean;
  bad: boolean;
  direction: -1 | 0 | 1;
  label: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        good && 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        bad && 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
        !good && !bad && 'bg-muted text-muted-foreground',
      )}
    >
      {direction > 0 && <ArrowUp className="size-3.5" aria-hidden />}
      {direction < 0 && <ArrowDown className="size-3.5" aria-hidden />}
      {label}
    </span>
  );
}

export function HomeSkeleton() {
  const i18n = useT();
  return (
    <div className="space-y-4 pt-4" aria-busy="true" aria-label={i18n.app.loading}>
      <Skeleton className="mx-auto h-8 w-40" />
      <Skeleton className="h-64 w-full rounded-2xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}

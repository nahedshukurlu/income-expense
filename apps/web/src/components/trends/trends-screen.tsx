'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeChangePercent,
  formatMoney,
  type TrendCategory,
  type TrendResponse,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { Segmented } from '@/components/common/segmented';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { monthLabel, monthShortLabel } from '@/lib/dates';
import { getLocaleFormat, useT } from '@/lib/i18n';
import { useTrend } from '@/lib/queries';
import { cn } from '@/lib/utils';

const MONTHS = 6;

export function TrendsScreen() {
  const t = useT();
  usePageTitle(t.trends.title);
  const trend = useTrend(MONTHS);

  return (
    <>
      <PageHeader title={t.trends.title} subtitle={t.trends.subtitle} />
      {trend.isPending ? (
        <div className="space-y-4" aria-busy="true" aria-label={t.app.loading}>
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : trend.isError ? (
        <ErrorState error={trend.error} onRetry={() => void trend.refetch()} />
      ) : trend.data.series.every((m) => m.income === 0 && m.expense === 0) ? (
        <EmptyState emoji="📈" title={t.trends.emptyTitle} text={t.trends.emptyText} />
      ) : (
        <TrendContent data={trend.data} />
      )}
    </>
  );
}

type TrendView = 'cashflow' | 'categories' | 'essential';

function TrendContent({ data }: { data: TrendResponse }) {
  const t = useT();
  const [view, setView] = useState<TrendView>('cashflow');

  return (
    <div className="space-y-4">
      <Segmented
        label={t.trends.views}
        size="sm"
        value={view}
        onChange={setView}
        options={[
          { value: 'cashflow', label: t.trends.viewCashflow },
          { value: 'categories', label: t.trends.viewCategories },
          { value: 'essential', label: t.trends.viewEssential },
        ]}
      />
      {view === 'cashflow' ? (
        <CashflowView data={data} />
      ) : view === 'categories' ? (
        <>
          <StackedCategoryChart
            categories={data.categories}
            rows={data.series.map((s) => ({
              month: s.month,
              total: s.total,
              byCategory: s.byCategory,
            }))}
            label={t.trends.chartLabel}
          />
          <DirectionList data={data} />
        </>
      ) : data.essentialCategories.length === 0 ? (
        <EmptyState emoji="🏦" title={t.trends.essentialEmpty} text={t.trends.essentialHint} />
      ) : (
        <>
          <p className="px-1 text-xs text-muted-foreground">{t.trends.essentialHint}</p>
          <StackedCategoryChart
            categories={data.essentialCategories}
            rows={data.series.map((s) => ({
              month: s.month,
              total: s.essentialTotal,
              byCategory: s.essentialByCategory,
            }))}
            label={t.trends.essentialLabel}
          />
        </>
      )}
    </div>
  );
}

/** Income vs expense bars per month with the net (savings) as a line. */
function CashflowView({ data }: { data: TrendResponse }) {
  const t = useT();
  const totalNet = data.series.reduce((s, m) => s + m.net, 0);
  const deficit = totalNet < 0;
  const summary = data.series
    .map(
      (s) =>
        `${monthLabel(s.month)}: ${t.home.income} ${formatMoney(s.income)}, ${t.home.expense} ${formatMoney(s.expense)}, ${t.trends.netLine} ${formatMoney(s.net)}`,
    )
    .join('; ');

  return (
    <section className="rounded-2xl border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm text-muted-foreground">
          {deficit ? t.trends.totalDeficit : t.trends.totalSaved}
        </h2>
        <p
          className={cn(
            'tabular text-xl font-bold',
            deficit ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400',
          )}
        >
          {formatMoney(totalNet)}
        </p>
      </div>
      <div className="mt-3 h-72" role="img" aria-label={`${t.trends.cashflowLabel}. ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data.series} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="month"
              tickFormatter={monthShortLabel}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
            />
            <YAxis hide />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              content={(props) => (
                <CashflowTooltip active={props.active} label={props.label} data={data} />
              )}
            />
            <Bar
              dataKey="income"
              name={t.home.income}
              fill={INCOME_COLOR}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="expense"
              name={t.home.expense}
              fill={EXPENSE_COLOR}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
            <Line
              dataKey="net"
              name={t.trends.netLine}
              type="monotone"
              stroke="var(--foreground)"
              strokeWidth={2}
              dot={{ r: 3, fill: 'var(--foreground)' }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        <LegendItem color={INCOME_COLOR} label={t.home.income} />
        <LegendItem color={EXPENSE_COLOR} label={t.home.expense} />
        <LegendItem color="var(--foreground)" label={t.trends.netLine} line />
      </ul>
    </section>
  );
}

const INCOME_COLOR = '#059669';
const EXPENSE_COLOR = '#EF4444';

function LegendItem({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        className={line ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-full'}
        style={{ backgroundColor: color }}
        aria-hidden
      />
      {label}
    </li>
  );
}

function CashflowTooltip({
  active,
  label,
  data,
}: {
  active?: boolean;
  label?: unknown;
  data: TrendResponse;
}) {
  const t = useT();
  const series = data.series.find((s) => s.month === String(label));
  if (!active || !series) return null;
  const rows = [
    { name: t.home.income, value: series.income, color: INCOME_COLOR },
    { name: t.home.expense, value: series.expense, color: EXPENSE_COLOR },
  ];
  return (
    <div className="min-w-44 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md">
      <p className="mb-2 text-sm font-semibold">{monthLabel(series.month)}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: r.color }}
                aria-hidden
              />
              {r.name}
            </span>
            <span className="tabular">{formatMoney(r.value)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
        <span>{series.net < 0 ? t.home.deficit : t.home.savings}</span>
        <span className="tabular">{formatMoney(series.net)}</span>
      </p>
    </div>
  );
}

interface StackRow {
  month: string;
  total: number;
  byCategory: Record<string, number>;
}

function StackedCategoryChart({
  categories,
  rows,
  label,
}: {
  categories: TrendCategory[];
  rows: StackRow[];
  label: string;
}) {
  const t = useT();
  const chartData = rows.map((r) => ({ month: r.month, total: r.total, ...r.byCategory }));
  const summary = rows.map((r) => `${monthLabel(r.month)}: ${formatMoney(r.total)}`).join(', ');

  return (
    <section className="rounded-2xl border bg-card p-4">
      <div className="h-72" role="img" aria-label={`${label}. ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="month"
              tickFormatter={monthShortLabel}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
            />
            <YAxis hide />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              content={(props) => (
                <TrendTooltip
                  active={props.active}
                  payload={props.payload}
                  label={props.label}
                  rows={rows}
                />
              )}
            />
            {categories.map((c, i) => (
              <Bar
                key={c.categoryId}
                dataKey={c.categoryId}
                name={c.name}
                stackId="total"
                fill={c.color}
                isAnimationActive={false}
                radius={i === categories.length - 1 ? [4, 4, 0, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5" aria-label={t.categories.title}>
        {categories.map((c) => (
          <li key={c.categoryId} className="flex items-center gap-1.5 text-xs">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: c.color }}
              aria-hidden
            />
            {c.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DirectionList({ data }: { data: TrendResponse }) {
  const t = useT();
  // Direction: last complete month vs. the average of the complete months before it.
  const complete = data.series.slice(0, -1); // the current month is still in progress
  const last = complete.at(-1);
  const earlier = complete.slice(0, -1);
  if (!last || earlier.length === 0) return null;

  return (
    <section className="rounded-2xl border bg-card p-4" aria-labelledby="direction-title">
      <h2 id="direction-title" className="text-sm font-semibold">
        {t.trends.direction}
      </h2>
      <p className="text-xs text-muted-foreground">{t.trends.directionHint}</p>
      <ul className="mt-3 space-y-1">
        {data.categories.map((c) => {
          const lastValue = last.byCategory[c.categoryId] ?? 0;
          const avg = Math.round(
            earlier.reduce((s, m) => s + (m.byCategory[c.categoryId] ?? 0), 0) / earlier.length,
          );
          const change = computeChangePercent(lastValue, avg);
          return (
            <li key={c.categoryId} className="flex min-h-12 items-center gap-3">
              <CategoryAvatar avatar={c.avatar} color={c.color} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{c.name}</span>
                  {c.isEssential && <EssentialBadge />}
                </span>
                <span className="tabular block text-xs text-muted-foreground">
                  {formatMoney(lastValue)}
                </span>
              </span>
              <Direction change={change} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Direction({ change }: { change: number | null }) {
  const t = useT();
  if (change === null) {
    return (
      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
        {t.trends.newCategory}
      </span>
    );
  }
  const pct = `${Math.abs(change).toLocaleString(getLocaleFormat().tag)}%`;
  const up = change > 2;
  const down = change < -2;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        up && 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
        down && 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        !up && !down && 'bg-muted text-muted-foreground',
      )}
    >
      {up ? (
        <ArrowUp className="size-3.5" aria-hidden />
      ) : down ? (
        <ArrowDown className="size-3.5" aria-hidden />
      ) : (
        <Minus className="size-3.5" aria-hidden />
      )}
      {up ? t.trends.up(pct) : down ? t.trends.down(pct) : t.trends.stable}
    </span>
  );
}

interface TooltipEntry {
  dataKey?: unknown;
  name?: unknown;
  value?: unknown;
  color?: string;
}

function TrendTooltip({
  active,
  payload,
  label,
  rows,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  label?: unknown;
  rows: StackRow[];
}) {
  const t = useT();
  if (!active || !payload?.length) return null;
  const month = String(label);
  const series = rows.find((s) => s.month === month);
  return (
    <div className="min-w-44 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md">
      <p className="mb-2 text-sm font-semibold">{monthLabel(month)}</p>
      <ul className="space-y-1">
        {[...payload]
          .filter((p) => Number(p.value) > 0)
          .reverse()
          .map((p) => (
            <li key={String(p.dataKey)} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: p.color }}
                  aria-hidden
                />
                {String(p.name)}
              </span>
              <span className="tabular">{formatMoney(Number(p.value))}</span>
            </li>
          ))}
      </ul>
      {series && (
        <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
          <span>{t.trends.monthTotal}</span>
          <span className="tabular">{formatMoney(series.total)}</span>
        </p>
      )}
    </div>
  );
}

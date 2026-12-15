'use client';

import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { formatMoney, type MonthStats } from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { EmptyState } from '@/components/common/states';
import { dayOfMonth } from '@/lib/dates';
import { getLocaleFormat, useT } from '@/lib/i18n';
import type { EssentialFilter } from '@/lib/queries';

interface Props {
  /** Fetched with `essential`: expense figures are already narrowed by it. */
  stats: MonthStats;
  essential: EssentialFilter;
  onSelectCategory: (categoryId: string) => void;
}

export function ChartView({ stats, essential, onSelectCategory }: Props) {
  const t = useT();
  if (stats.expenseCount === 0 && stats.incomeCount === 0)
    return <EmptyState emoji="📊" title={t.charts.noData} />;

  const byCategory = stats.expenseByCategory;
  const summary = byCategory.map((c) => `${c.name} ${c.percent}%`).join(', ');
  const expenseLabel =
    essential === 'essential'
      ? t.home.essentialExpenses
      : essential === 'other'
        ? t.home.otherExpenses
        : t.home.expense;

  return (
    <div className="space-y-4">
      <IncomeVsExpense
        income={stats.incomeTotal}
        expense={stats.expenseTotal}
        expenseLabel={expenseLabel}
      />

      {stats.expenseCount > 0 && (
        <>
          {/* Donut by category */}
          <section className="rounded-2xl border bg-card p-4" aria-labelledby="donut-title">
            <h2 id="donut-title" className="text-sm font-semibold">
              {t.charts.byCategory}
            </h2>
            <p className="text-xs text-muted-foreground">{t.charts.byCategoryHint}</p>
            <div
              className="relative mx-auto mt-2 aspect-square w-full max-w-64"
              role="img"
              aria-label={t.charts.donutLabel(summary)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byCategory}
                    dataKey="total"
                    nameKey="name"
                    innerRadius="62%"
                    outerRadius="95%"
                    paddingAngle={byCategory.length > 1 ? 1.5 : 0}
                    stroke="none"
                    isAnimationActive={false}
                    onClick={(entry: { payload?: { categoryId?: string } }) => {
                      const id = entry.payload?.categoryId;
                      if (id) onSelectCategory(id);
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {byCategory.map((c) => (
                      <Cell key={c.categoryId} fill={c.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs text-muted-foreground">{t.charts.total}</span>
                <span className="tabular text-lg font-bold">{formatMoney(stats.expenseTotal)}</span>
              </div>
            </div>
          </section>

          {/* Daily bars */}
          <section className="rounded-2xl border bg-card p-4" aria-labelledby="daily-title">
            <h2 id="daily-title" className="text-sm font-semibold">
              {essential === 'essential'
                ? t.charts.essentialDaily
                : essential === 'other'
                  ? t.charts.otherDaily
                  : t.charts.daily}
            </h2>
            <div className="mt-3 h-40" role="img" aria-label={t.charts.dailyLabel}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byDay} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <XAxis
                    dataKey="date"
                    tickFormatter={dayOfMonth}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    minTickGap={8}
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--muted)' }}
                    formatter={(value) => [formatMoney(Number(value)), t.charts.total]}
                    labelFormatter={(label) => dayOfMonth(String(label))}
                    contentStyle={{
                      background: 'var(--popover)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      color: 'var(--popover-foreground)',
                    }}
                  />
                  <Bar
                    dataKey="total"
                    fill="var(--primary)"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Ranking */}
          <section className="rounded-2xl border bg-card p-4" aria-labelledby="ranking-title">
            <h2 id="ranking-title" className="mb-2 text-sm font-semibold">
              {t.charts.ranking}
            </h2>
            <ol className="space-y-1">
              {byCategory.map((c) => (
                <li key={c.categoryId}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(c.categoryId)}
                    aria-label={t.charts.showInList(c.name)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-xl px-1 py-2 text-left hover:bg-muted"
                  >
                    <CategoryAvatar avatar={c.avatar} color={c.color} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{c.name}</span>
                          {c.isEssential && <EssentialBadge />}
                        </span>
                        <span className="tabular shrink-0 text-sm font-semibold">
                          {formatMoney(c.total)}
                        </span>
                      </span>
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.max(c.percent, 1)}%`,
                              backgroundColor: c.color,
                            }}
                          />
                        </span>
                        <span className="tabular w-12 text-right text-xs text-muted-foreground">
                          {c.percent.toLocaleString(getLocaleFormat().tag)}%
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

/** Two bars: the month's income vs (filtered) expenses. */
function IncomeVsExpense({
  income,
  expense,
  expenseLabel,
}: {
  income: number;
  expense: number;
  expenseLabel: string;
}) {
  const t = useT();
  const max = Math.max(income, expense, 1);
  const rows = [
    { label: t.home.income, value: income, bar: 'bg-emerald-600 dark:bg-emerald-500' },
    { label: expenseLabel, value: expense, bar: 'bg-red-500 dark:bg-red-400' },
  ];
  return (
    <section className="rounded-2xl border bg-card p-4" aria-labelledby="income-expense-title">
      <h2 id="income-expense-title" className="mb-3 text-sm font-semibold">
        {t.charts.incomeVsExpense}
      </h2>
      <div
        role="img"
        aria-label={t.charts.incomeVsExpenseLabel(formatMoney(income), formatMoney(expense))}
        className="space-y-2.5"
      >
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
            <span className="truncate text-xs text-muted-foreground">{r.label}</span>
            <span className="h-3 overflow-hidden rounded-full bg-muted">
              <span
                className={`block h-full rounded-full ${r.bar}`}
                style={{ width: `${r.value === 0 ? 0 : Math.max((r.value / max) * 100, 2)}%` }}
              />
            </span>
            <span className="tabular text-right text-sm font-semibold">{formatMoney(r.value)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

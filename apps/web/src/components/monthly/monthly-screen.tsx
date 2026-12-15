'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { ArrowLeft, ChevronDown, Pencil, Plus, Square, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  MONTHLY_ITEM_TITLE_MAX_LENGTH,
  currentMonthKey,
  formatMoney,
  isWithinPeriod,
  parseMonthKey,
  type AmountScope,
  type MonthlyItem,
  type TransactionType,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { CategoryGrid, useTransactionSheet } from '@/components/transaction/transaction-sheet';
import { MonthField } from '@/components/transaction/month-field';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { monthLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { useSkipMonth, useUpdateMonthlyItem } from '@/lib/monthly-mutations';
import { useCategories, useCategoryMap, useMonthlyItems, useUser } from '@/lib/queries';
import { cn } from '@/lib/utils';
import {
  AmountDialog,
  DeleteDialog,
  MonthlyItemRow,
  StopDialog,
  periodLabel,
  signedItemMoney,
} from './monthly-actions';

export function MonthlyScreen() {
  const i18n = useT();
  const m = i18n.monthly;
  usePageTitle(m.title);
  const id = useSearchParams().get('id');
  const items = useMonthlyItems();

  if (items.isPending) {
    return (
      <div className="space-y-3 pt-6" aria-busy="true" aria-label={i18n.app.loading}>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }
  if (items.isError) {
    return (
      <>
        <PageHeader title={m.title} />
        <ErrorState error={items.error} onRetry={() => void items.refetch()} />
      </>
    );
  }
  if (id) {
    const item = items.data.find((i) => i.id === id);
    return item ? <MonthlyItemDetail item={item} /> : <NotFound />;
  }
  return <MonthlyList items={items.data} />;
}

function NotFound() {
  const m = useT().monthly;
  return (
    <>
      <BackLink />
      <EmptyState emoji="🔍" title={m.notFound} />
    </>
  );
}

function BackLink() {
  const m = useT().monthly;
  return (
    <Link
      href="/monthly"
      className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 pt-4 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {m.back}
    </Link>
  );
}

// ---- List --------------------------------------------------------------------------------

function MonthlyList({ items }: { items: MonthlyItem[] }) {
  const i18n = useT();
  const m = i18n.monthly;
  const sheet = useTransactionSheet();
  const { timezone } = useUser();
  const current = currentMonthKey(timezone);

  // Totals: recurring items that count in the current month.
  const recurringNow = items.filter((i) => i.isRecurring && i.isActiveThisMonth);
  const totalOf = (type: TransactionType) =>
    recurringNow.filter((i) => i.type === type).reduce((s, i) => s + i.currentAmountMinor, 0);
  const income = totalOf('INCOME');
  const fixed = totalOf('EXPENSE');
  const left = income - fixed;

  return (
    <>
      <PageHeader title={m.title} subtitle={m.subtitle} />

      <section
        aria-label={m.totalsHint}
        className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border bg-card p-4"
      >
        <Total
          label={m.totalIncome}
          value={income}
          className="text-emerald-700 dark:text-emerald-400"
        />
        <Total label={m.totalFixed} value={fixed} />
        <div className="col-span-2 flex items-baseline justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
          <span className="text-sm">{m.totalLeft}</span>
          <span
            className={cn(
              'tabular shrink-0 font-semibold',
              left < 0 && 'text-red-700 dark:text-red-400',
            )}
          >
            {formatMoney(left)}
          </span>
        </div>
        <p className="col-span-2 text-xs text-muted-foreground">
          {m.totalsHint} ({monthLabel(current)})
        </p>
      </section>

      <div className="space-y-6">
        <ItemSection
          title={m.incomeSection}
          empty={m.emptyIncome}
          items={items.filter((i) => i.type === 'INCOME')}
          onAdd={() => sheet.openNew({ type: 'INCOME' })}
          addLabel={i18n.home.addIncome}
        />
        <ItemSection
          title={m.fixedSection}
          empty={m.emptyFixed}
          items={items.filter((i) => i.type === 'EXPENSE')}
          onAdd={() => sheet.openNew({ type: 'EXPENSE', fixed: true })}
          addLabel={i18n.transaction.newFixedTitle}
        />
      </div>
    </>
  );
}

function Total({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('tabular truncate text-lg font-bold', className)}>{formatMoney(value)}</p>
    </div>
  );
}

function ItemSection({
  title,
  empty,
  items,
  onAdd,
  addLabel,
}: {
  title: string;
  empty: string;
  items: MonthlyItem[];
  onAdd: () => void;
  addLabel: string;
}) {
  const m = useT().monthly;
  const categories = useCategoryMap();
  const active = items.filter((i) => !i.isEnded);
  const ended = items.filter((i) => i.isEnded);
  const id = `section-${title}`;

  const list = (list: MonthlyItem[]) => (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {list.map((item) => (
        <li key={item.id}>
          <MonthlyItemRow
            item={item}
            category={categories.get(item.categoryId)}
            amountMinor={item.currentAmountMinor}
            subtitle={periodLabel(item)}
            ended={item.isEnded}
            href={`/monthly?id=${item.id}`}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 id={id} className="text-sm font-semibold text-muted-foreground">
          {title}
        </h2>
        <Button variant="outline" className="h-11" onClick={onAdd} aria-label={addLabel}>
          <Plus className="size-4" aria-hidden />
          {m.add}
        </Button>
      </div>
      {active.length > 0 ? (
        list(active)
      ) : (
        <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
          {empty}
        </p>
      )}
      {ended.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-1 text-sm font-medium text-muted-foreground">
            <ChevronDown
              className="size-4 transition-transform group-open:rotate-180"
              aria-hidden
            />
            {m.endedSection(ended.length)}
          </summary>
          {list(ended)}
        </details>
      )}
    </section>
  );
}

// ---- Detail ------------------------------------------------------------------------------

function MonthlyItemDetail({ item }: { item: MonthlyItem }) {
  const m = useT().monthly;
  const router = useRouter();
  const { timezone } = useUser();
  const categories = useCategoryMap();
  const skip = useSkipMonth();
  const category = categories.get(item.categoryId);
  const current = currentMonthKey(timezone);
  const inPeriodNow = isWithinPeriod(item, current);
  const [scope, setScope] = useState<AmountScope | null>(null);
  const [dialog, setDialog] = useState<'stop' | 'delete' | 'edit' | null>(null);
  // "From this month" / "stop" act on the current month (or the start, if it is later).
  const actionMonth = current < item.startMonth ? item.startMonth : current;

  return (
    <>
      <BackLink />
      <header className="flex items-center gap-3 pt-3 pb-4">
        <CategoryAvatar
          avatar={category?.avatar ?? '📦'}
          color={category?.color ?? '#64748B'}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight">{item.title}</h1>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {category?.name} · {periodLabel(item)}
            {item.type === 'EXPENSE' && item.isEssential && <EssentialBadge />}
          </p>
        </div>
      </header>

      <div className="space-y-4">
        <section className="rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">{m.currentAmount}</p>
          <p
            className={cn(
              'tabular text-3xl font-bold',
              item.type === 'INCOME' && 'text-emerald-700 dark:text-emerald-400',
            )}
          >
            {signedItemMoney(item, item.currentAmountMinor)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {item.isRecurring && (inPeriodNow || current < item.startMonth) && (
              <Button
                variant="outline"
                className="h-11"
                onClick={() => setScope('from_this_month')}
              >
                {m.changeFromThisMonth}
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => setScope('all_months')}>
              {m.changeAllMonths}
            </Button>
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4" aria-labelledby="history-title">
          <h2 id="history-title" className="mb-2 text-sm font-semibold">
            {m.history}
          </h2>
          <ul className="space-y-1 text-sm">
            {[...item.amounts].reverse().map((a) => (
              <li key={a.effectiveFrom} className="tabular flex min-h-8 items-center">
                {m.historyFrom(monthLabel(a.effectiveFrom), formatMoney(a.amountMinor))}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border bg-card p-4" aria-labelledby="exceptions-title">
          <h2 id="exceptions-title" className="mb-2 text-sm font-semibold">
            {m.exceptions}
          </h2>
          {item.overrides.length === 0 ? (
            <p className="text-sm text-muted-foreground">{m.noExceptions}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {item.overrides.map((o) => (
                <li key={o.month} className="flex min-h-11 items-center justify-between gap-2">
                  <span className="tabular">
                    {o.isSkipped
                      ? m.exceptionSkipped(monthLabel(o.month))
                      : m.exceptionAmount(monthLabel(o.month), formatMoney(o.amountMinor ?? 0))}
                  </span>
                  {o.isSkipped && (
                    <Button
                      variant="outline"
                      className="h-11"
                      onClick={() => skip.mutate({ id: item.id, month: o.month, skip: false })}
                    >
                      {m.restore}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-2">
          <Button
            variant="outline"
            className="h-11 justify-start"
            onClick={() => setDialog('edit')}
          >
            <Pencil className="size-4" aria-hidden />
            {m.edit}
          </Button>
          {item.isRecurring && !item.isEnded && actionMonth > item.startMonth && (
            <Button
              variant="outline"
              className="h-11 justify-start"
              onClick={() => setDialog('stop')}
            >
              <Square className="size-4" aria-hidden />
              {m.stopFromThisMonth}
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 justify-start text-destructive"
            onClick={() => setDialog('delete')}
          >
            <Trash2 className="size-4" aria-hidden />
            {m.deleteAll}
          </Button>
        </section>
      </div>

      <AmountDialog
        item={item}
        month={actionMonth}
        initialAmountMinor={item.currentAmountMinor}
        scope={scope}
        onClose={() => setScope(null)}
      />
      <StopDialog
        item={item}
        month={actionMonth}
        open={dialog === 'stop'}
        onClose={() => setDialog(null)}
      />
      <DeleteDialog
        item={item}
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        onDeleted={() => router.replace('/monthly')}
      />
      <EditItemDrawer item={item} open={dialog === 'edit'} onClose={() => setDialog(null)} />
    </>
  );
}

function EditItemDrawer({
  item,
  open,
  onClose,
}: {
  item: MonthlyItem;
  open: boolean;
  onClose: () => void;
}) {
  const m = useT().monthly;
  useBackToClose(open, onClose);
  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()} repositionInputs={false}>
      <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-lg">
        <DrawerHeader className="text-left">
          <DrawerTitle>{m.editTitle}</DrawerTitle>
          <DrawerDescription className="sr-only">{item.title}</DrawerDescription>
        </DrawerHeader>
        {open && <EditItemForm item={item} onDone={onClose} />}
      </DrawerContent>
    </Drawer>
  );
}

function EditItemForm({ item, onDone }: { item: MonthlyItem; onDone: () => void }) {
  const i18n = useT();
  const m = i18n.monthly;
  const { data: categories = [] } = useCategories();
  const update = useUpdateMonthlyItem();
  const { timezone } = useUser();
  const [title, setTitle] = useState(item.title);
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [isEssential, setIsEssential] = useState(item.isEssential);
  const [endMonth, setEndMonth] = useState<string | null>(item.endMonth);
  const pickable = categories.filter(
    (c) => c.type === item.type && (!c.isArchived || c.id === item.categoryId),
  );
  const trimmed = title.trim();
  const titleError = trimmed.length === 0 ? i18n.transaction.validation.titleRequired : null;
  const endError =
    endMonth !== null && endMonth < item.startMonth
      ? i18n.transaction.validation.endBeforeStart
      : null;
  const currentYear = parseMonthKey(currentMonthKey(timezone)).year;

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (titleError || endError) return;
        onDone();
        update.mutate({
          id: item.id,
          body: {
            title: trimmed,
            categoryId,
            endMonth,
            ...(item.type === 'EXPENSE' ? { isEssential } : {}),
          },
        });
      }}
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        <div className="space-y-2">
          <Label htmlFor="edit-title">{i18n.transaction.title}</Label>
          <Input
            id="edit-title"
            value={title}
            maxLength={MONTHLY_ITEM_TITLE_MAX_LENGTH}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={!!titleError}
            className="h-11 text-base md:text-sm"
          />
          {titleError && <p className="text-sm text-destructive">{titleError}</p>}
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{i18n.transaction.category}</legend>
          <CategoryGrid categories={pickable} value={categoryId} onChange={setCategoryId} />
        </fieldset>

        {item.type === 'EXPENSE' && (
          <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="edit-essential" className="text-sm font-medium">
                {m.essential}
              </Label>
              <p id="edit-essential-hint" className="text-xs text-muted-foreground">
                {m.essentialHint}
              </p>
            </div>
            <Switch
              id="edit-essential"
              checked={isEssential}
              onCheckedChange={setIsEssential}
              aria-describedby="edit-essential-hint"
              className="mt-1"
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="edit-end">{i18n.transaction.endMonth}</Label>
          <MonthField
            id="edit-end"
            label={i18n.transaction.endMonth}
            value={endMonth}
            onChange={setEndMonth}
            allowEmpty
            fallback={item.startMonth}
            years={[parseMonthKey(item.startMonth).year, currentYear + 30]}
            invalid={!!endError}
            describedBy="edit-end-hint"
          />
          <p id="edit-end-hint" className="text-xs text-muted-foreground">
            {m.start}: {monthLabel(item.startMonth)} · {i18n.transaction.endMonthHint}
          </p>
          {endError && <p className="text-sm text-destructive">{endError}</p>}
        </div>
      </div>
      <div className="pb-safe border-t bg-popover p-4">
        <Button type="submit" className="h-12 w-full text-base font-semibold">
          {i18n.common.save}
        </Button>
      </div>
    </form>
  );
}

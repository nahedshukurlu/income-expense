'use client';

import { Loader2, Pencil, Trash2 } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  dayKeyOf,
  formatMoney,
  type Category,
  type MonthStats,
  type Transaction,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { EmptyState, ErrorState } from '@/components/common/states';
import { useTransactionSheet } from '@/components/transaction/transaction-sheet';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Skeleton } from '@/components/ui/skeleton';
import { dayLabel, timeLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { useCategoryMap, useTransactions, useUser, type TransactionsFilter } from '@/lib/queries';
import { isEssentialTx } from '@/lib/transaction-cache';
import { isOptimistic, useDeleteTransaction } from '@/lib/transaction-mutations';
import { cn } from '@/lib/utils';

interface Props {
  filter: TransactionsFilter;
  /** Month stats fetched with the same essential filter (for day totals). */
  stats: MonthStats | undefined;
}

/** "−12,50 ₼": day-level expenses are shown with a minus sign. */
export function expenseMoney(amountMinor: number): string {
  return `−${formatMoney(amountMinor)}`;
}

export function TransactionList({ filter, stats }: Props) {
  const t = useT();
  const { timezone } = useUser();
  const categories = useCategoryMap();
  const query = useTransactions(filter);
  const sheet = useTransactionSheet();
  const deleteMutation = useDeleteTransaction();
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<Transaction | null>(null);

  // Infinite scroll: load the next page when the sentinel scrolls into view.
  const sentinel = useRef<HTMLDivElement | null>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '400px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const groups = useMemo(() => {
    const items = query.data?.pages.flatMap((p) => p.items) ?? [];
    const byDay = new Map<string, Transaction[]>();
    for (const e of items) {
      const key = dayKeyOf(new Date(e.spentAt), timezone);
      const list = byDay.get(key);
      if (list) list.push(e);
      else byDay.set(key, [e]);
    }
    return [...byDay.entries()];
  }, [query.data, timezone]);

  const dayTotals = useMemo(
    () => new Map(stats?.byDay.map((d) => [d.date, d.total]) ?? []),
    [stats],
  );

  if (query.isPending) return <ListSkeleton />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const filtered = filter.categoryId !== null || filter.essential !== 'all';
  // Stats' daily totals cover rows not loaded yet, but only match a list without a category filter.
  const useStatsDayTotals = filter.categoryId === null;

  if (groups.length === 0) {
    return filtered ? (
      <EmptyState emoji="🔍" title={t.home.emptyFilteredTitle} text={t.home.emptyFilteredText} />
    ) : (
      <EmptyState emoji="🪙" title={t.home.emptyTitle} text={t.home.emptyText} />
    );
  }

  const remove = (e: Transaction) => {
    setOpenRowId(null);
    deleteMutation.mutate(e);
  };

  return (
    <div>
      <p className="sr-only">{t.transaction.rowHint}</p>
      {groups.map(([day, items]) => {
        const total =
          useStatsDayTotals && dayTotals.has(day)
            ? dayTotals.get(day)!
            : items.reduce((s, e) => s + e.amountMinor, 0);
        return (
          <section key={day} aria-labelledby={`day-${day}`} className="mb-4">
            <header className="flex items-baseline justify-between px-1 pb-1.5">
              <h3
                id={`day-${day}`}
                className="text-sm font-semibold text-muted-foreground first-letter:uppercase"
              >
                {dayLabel(day, timezone)}
              </h3>
              <span className="tabular text-sm text-muted-foreground">{expenseMoney(total)}</span>
            </header>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {items.map((e) => (
                <li key={e.id}>
                  <TransactionRow
                    transaction={e}
                    category={categories.get(e.categoryId)}
                    essential={isEssentialTx(e, categories)}
                    timeZone={timezone}
                    open={openRowId === e.id}
                    onOpenChange={(o) => setOpenRowId(o ? e.id : null)}
                    onEdit={() => {
                      setOpenRowId(null);
                      sheet.openEdit(e);
                    }}
                    onDelete={() => remove(e)}
                    onLongPress={() => setActionsFor(e)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <div ref={sentinel} aria-hidden className="h-px" />
      {isFetchingNextPage && (
        <p
          className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground"
          role="status"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden /> {t.home.loadingMore}
        </p>
      )}
      {!hasNextPage && groups.length > 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">{t.home.endOfList}</p>
      )}

      {/* Long-press / right-click menu */}
      <Drawer open={actionsFor !== null} onOpenChange={(o) => !o && setActionsFor(null)}>
        <DrawerContent className="mx-auto w-full max-w-lg">
          <DrawerHeader className="text-left">
            <DrawerTitle>{t.transaction.actionsTitle}</DrawerTitle>
            <DrawerDescription>
              {actionsFor &&
                `${categories.get(actionsFor.categoryId)?.name ?? ''} · ${expenseMoney(actionsFor.amountMinor)}`}
            </DrawerDescription>
          </DrawerHeader>
          <div className="pb-safe grid gap-2 p-4 pt-0">
            <Button
              variant="outline"
              className="h-12 justify-start text-base"
              onClick={() => {
                const e = actionsFor;
                setActionsFor(null);
                if (e) sheet.openEdit(e);
              }}
            >
              <Pencil className="size-5" aria-hidden /> {t.common.edit}
            </Button>
            <Button
              variant="outline"
              className="h-12 justify-start text-base text-destructive"
              onClick={() => {
                const e = actionsFor;
                setActionsFor(null);
                if (e) remove(e);
              }}
            >
              <Trash2 className="size-5" aria-hidden /> {t.common.delete}
            </Button>
            <Button variant="ghost" className="h-12 text-base" onClick={() => setActionsFor(null)}>
              {t.common.cancel}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

// ---- Row with swipe-to-reveal and long-press ------------------------------------------

const ACTIONS_WIDTH = 144; // two 72px buttons
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

function TransactionRow({
  transaction: expense,
  category,
  essential,
  timeZone,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  onLongPress,
}: {
  transaction: Transaction;
  category: Category | undefined;
  essential: boolean;
  timeZone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onLongPress: () => void;
}) {
  const t = useT();
  const pending = isOptimistic(expense);
  const [dragX, setDragX] = useState<number | null>(null);
  const gesture = useRef<{
    x: number;
    y: number;
    swiping: boolean;
    longPressed: boolean;
    timer?: ReturnType<typeof setTimeout>;
  } | null>(null);

  const offset = dragX ?? (open ? -ACTIONS_WIDTH : 0);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (pending || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const g = { x: e.clientX, y: e.clientY, swiping: false, longPressed: false } as NonNullable<
      typeof gesture.current
    >;
    g.timer = setTimeout(() => {
      g.longPressed = true;
      navigator.vibrate?.(15);
      onLongPress();
    }, LONG_PRESS_MS);
    gesture.current = g;
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.swiping && (Math.abs(dx) > MOVE_TOLERANCE || Math.abs(dy) > MOVE_TOLERANCE)) {
      clearTimeout(g.timer);
      if (Math.abs(dx) > Math.abs(dy)) {
        g.swiping = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } else {
        gesture.current = null; // vertical scroll: let the page scroll
        return;
      }
    }
    if (g.swiping) {
      const base = open ? -ACTIONS_WIDTH : 0;
      setDragX(Math.max(-ACTIONS_WIDTH - 24, Math.min(0, base + dx)));
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    clearTimeout(g.timer);
    if (g.swiping) {
      const finalX = dragX ?? 0;
      setDragX(null);
      onOpenChange(finalX < -ACTIONS_WIDTH / 2);
      return;
    }
    if (g.longPressed) return;
    if (open) onOpenChange(false);
    else onEdit();
  };

  const onPointerCancel = () => {
    if (gesture.current) clearTimeout(gesture.current.timer);
    gesture.current = null;
    setDragX(null);
  };

  const label = [
    category?.name ?? '',
    `${t.transaction.expenseLabel} ${formatMoney(expense.amountMinor)}`,
    essential ? t.transaction.essentialBadge : null,
    expense.description,
    timeLabel(expense.spentAt, timeZone),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="relative overflow-hidden">
      {/* Revealed actions */}
      <div className="absolute inset-y-0 right-0 flex" aria-hidden={!open}>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={onEdit}
          className="flex w-[72px] flex-col items-center justify-center gap-1 bg-sky-700 text-xs font-medium text-white"
        >
          <Pencil className="size-5" aria-hidden />
          {t.common.edit}
        </button>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={onDelete}
          className="flex w-[72px] flex-col items-center justify-center gap-1 bg-red-600 text-xs font-medium text-white"
        >
          <Trash2 className="size-5" aria-hidden />
          {t.common.delete}
        </button>
      </div>

      <button
        type="button"
        aria-label={label}
        aria-disabled={pending}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={(e) => {
          // Keyboard activation (Enter/Space) has detail === 0; pointer taps are handled above.
          if (e.detail === 0 && !pending) onEdit();
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Delete' || e.key === 'Backspace') && !pending) {
            e.preventDefault();
            onDelete();
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!pending) onLongPress();
        }}
        style={{ transform: `translateX(${offset}px)`, touchAction: 'pan-y' }}
        className={cn(
          'relative flex min-h-16 w-full items-center gap-3 bg-card px-3 py-2.5 text-left select-none',
          dragX === null && 'transition-transform duration-200',
          pending && 'opacity-60',
        )}
      >
        <CategoryAvatar avatar={category?.avatar ?? '📦'} color={category?.color ?? '#64748B'} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{category?.name}</span>
            {essential && <EssentialBadge />}
          </span>
          {expense.description && (
            // One line with an ellipsis; the full text is in the edit sheet (tap the row).
            <span className="block truncate text-sm text-muted-foreground">
              {expense.description.replace(/\s+/g, ' ')}
            </span>
          )}
        </span>
        <span className="flex flex-col items-end">
          <span className="tabular text-sm font-semibold">{expenseMoney(expense.amountMinor)}</span>
          <span className="tabular text-xs text-muted-foreground">
            {timeLabel(expense.spentAt, timeZone)}
          </span>
        </span>
      </button>
    </div>
  );
}

function ListSkeleton() {
  const t = useT();
  return (
    <div className="space-y-2" aria-busy="true" aria-label={t.app.loading}>
      <Skeleton className="h-4 w-24" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}

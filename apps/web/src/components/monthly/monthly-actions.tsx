'use client';

import {
  Ban,
  CalendarClock,
  CalendarRange,
  ChevronRight,
  Info,
  Pencil,
  RotateCcw,
  Square,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ComponentType, type ReactNode } from 'react';
import {
  formatMoney,
  minorToDecimalString,
  parseAmountToMinor,
  type AmountScope,
  type Category,
  type MonthlyItem,
  type MonthlyItemInMonth,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Label } from '@/components/ui/label';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { monthLabel } from '@/lib/dates';
import { getT, useT } from '@/lib/i18n';
import {
  useDeleteMonthlyItem,
  useSetMonthlyAmount,
  useSkipMonth,
  useStopMonthlyItem,
} from '@/lib/monthly-mutations';
import { cn } from '@/lib/utils';

/** "Yanvar 2026 – davam edir" / "Mart 2024 – Fevral 2035" / "Dekabr 2026" (one-time). */
export function periodLabel(item: Pick<MonthlyItem, 'startMonth' | 'endMonth'>): string {
  const m = getT().monthly;
  if (item.endMonth === item.startMonth) return monthLabel(item.startMonth);
  return m.period(monthLabel(item.startMonth), item.endMonth ? monthLabel(item.endMonth) : null);
}

export function signedItemMoney(item: Pick<MonthlyItem, 'type'>, amountMinor: number): string {
  return `${item.type === 'INCOME' ? '+' : '−'}${formatMoney(amountMinor)}`;
}

function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-px text-[10px] leading-4 font-semibold text-muted-foreground',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** One monthly item: avatar, title, badges, amount. Renders as a button or a link. */
export function MonthlyItemRow({
  item,
  category,
  amountMinor,
  subtitle,
  skipped,
  overridden,
  ended,
  onClick,
  href,
}: {
  item: MonthlyItem;
  category: Category | undefined;
  amountMinor: number;
  subtitle?: string;
  skipped?: boolean;
  overridden?: boolean;
  ended?: boolean;
  onClick?: () => void;
  href?: string;
}) {
  const m = useT().monthly;
  const income = item.type === 'INCOME';
  const content = (
    <>
      <CategoryAvatar
        avatar={category?.avatar ?? '📦'}
        color={category?.color ?? '#64748B'}
        className={cn(skipped && 'opacity-50 grayscale')}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={cn('truncate text-sm font-medium', skipped && 'line-through')}>
            {item.title}
          </span>
          {item.isRecurring ? <Badge>{m.recurringBadge}</Badge> : <Badge>{m.oneTimeBadge}</Badge>}
          {item.type === 'EXPENSE' && item.isEssential && <EssentialBadge />}
          {ended && <Badge>{m.endedBadge}</Badge>}
        </span>
        {(skipped || overridden || subtitle) && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {skipped ? m.skippedBadge : overridden ? m.overriddenBadge : subtitle}
          </span>
        )}
      </span>
      <span
        className={cn(
          'tabular shrink-0 text-sm font-semibold',
          income && 'text-emerald-700 dark:text-emerald-400',
          skipped && 'text-muted-foreground line-through',
        )}
      >
        {signedItemMoney(item, amountMinor)}
      </span>
      {href && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  );
  const className = cn(
    'flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted',
    skipped && 'opacity-70',
  );
  const label = m.itemLabel(
    item.title,
    signedItemMoney(item, amountMinor),
    skipped ? m.skippedBadge : (subtitle ?? periodLabel(item)),
  );
  return href ? (
    <Link href={href} className={className} aria-label={label}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className} aria-label={label}>
      {content}
    </button>
  );
}

// ---- Action sheet (home screen) ----------------------------------------------------------

type Dialog = { kind: 'amount'; scope: AmountScope } | { kind: 'stop' } | { kind: 'delete' };

/** Actions for one item in one month: change amount (3 scopes), skip/restore, stop, delete. */
export function MonthlyItemActions({
  item,
  onClose,
}: {
  item: MonthlyItemInMonth | null;
  onClose: () => void;
}) {
  const m = useT().monthly;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const router = useRouter();
  const skip = useSkipMonth();
  // Keep the last item while the drawer animates closed.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  useBackToClose(item !== null && dialog === null, onClose);

  const open = (d: Dialog) => {
    setDialog(d);
    onClose();
  };
  const current = shown;

  const actions: {
    icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    label: string;
    onClick: () => void;
    destructive?: boolean;
    hidden?: boolean;
  }[] = current
    ? [
        {
          icon: CalendarClock,
          label: m.changeOnlyThisMonth,
          onClick: () => open({ kind: 'amount', scope: 'only_this_month' }),
          hidden: current.isSkipped,
        },
        {
          icon: CalendarRange,
          label: m.changeFromThisMonth,
          onClick: () => open({ kind: 'amount', scope: 'from_this_month' }),
          hidden: !current.isRecurring,
        },
        {
          icon: Pencil,
          label: m.changeAllMonths,
          onClick: () => open({ kind: 'amount', scope: 'all_months' }),
        },
        current.isSkipped
          ? {
              icon: RotateCcw,
              label: m.restoreThisMonth,
              onClick: () => {
                onClose();
                skip.mutate({ id: current.id, month: current.month, skip: false });
              },
            }
          : {
              icon: Ban,
              label: m.skipThisMonth,
              onClick: () => {
                onClose();
                skip.mutate({ id: current.id, month: current.month, skip: true });
              },
            },
        {
          icon: Square,
          label: m.stopFromThisMonth,
          onClick: () => open({ kind: 'stop' }),
          // Stopping in the start month would remove it entirely: offer delete instead.
          hidden: !current.isRecurring || current.month <= current.startMonth,
        },
        {
          icon: Info,
          label: m.details,
          onClick: () => {
            onClose();
            router.push(`/monthly?id=${current.id}`);
          },
        },
        {
          icon: Trash2,
          label: m.deleteAll,
          onClick: () => open({ kind: 'delete' }),
          destructive: true,
        },
      ]
    : [];

  return (
    <>
      <Drawer open={item !== null} onOpenChange={(o) => !o && onClose()}>
        <DrawerContent className="mx-auto w-full max-w-lg">
          <DrawerHeader className="text-left">
            <DrawerTitle>{current?.title}</DrawerTitle>
            <DrawerDescription>
              {current &&
                m.actionsDescription(
                  monthLabel(current.month),
                  current.isSkipped
                    ? m.skippedBadge
                    : signedItemMoney(current, current.amountMinor),
                )}
            </DrawerDescription>
          </DrawerHeader>
          <ul className="pb-safe px-2 pb-4">
            {actions
              .filter((a) => !a.hidden)
              .map(({ icon: Icon, label, onClick, destructive }) => (
                <li key={label}>
                  <button
                    type="button"
                    onClick={onClick}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-muted',
                      destructive && 'text-destructive',
                    )}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden />
                    {label}
                  </button>
                </li>
              ))}
          </ul>
        </DrawerContent>
      </Drawer>

      {current && (
        <>
          <AmountDialog
            item={current}
            month={current.month}
            initialAmountMinor={current.amountMinor}
            scope={dialog?.kind === 'amount' ? dialog.scope : null}
            onClose={() => setDialog(null)}
          />
          <StopDialog
            item={current}
            month={current.month}
            open={dialog?.kind === 'stop'}
            onClose={() => setDialog(null)}
          />
          <DeleteDialog
            item={current}
            open={dialog?.kind === 'delete'}
            onClose={() => setDialog(null)}
          />
        </>
      )}
    </>
  );
}

// ---- Dialogs (also used by the detail page) ---------------------------------------------

export function AmountDialog({
  item,
  month,
  initialAmountMinor,
  scope,
  onClose,
}: {
  item: MonthlyItem;
  month: string;
  initialAmountMinor: number;
  /** null = closed. */
  scope: AmountScope | null;
  onClose: () => void;
}) {
  const i18n = useT();
  const m = i18n.monthly;
  const setAmount = useSetMonthlyAmount();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastScope, setLastScope] = useState<AmountScope | null>(null);
  // Reset the field every time the dialog opens.
  if (scope !== lastScope) {
    setLastScope(scope);
    if (scope) {
      setValue(minorToDecimalString(initialAmountMinor).replace('.', ','));
      setError(null);
    }
  }
  useBackToClose(scope !== null, onClose);
  const shownScope = scope ?? lastScope ?? 'only_this_month';
  const label = monthLabel(month);

  const submit = () => {
    const amountMinor = parseAmountToMinor(value);
    if (amountMinor === null) {
      setError(i18n.transaction.validation.amountInvalid);
      return;
    }
    onClose();
    setAmount.mutate({ id: item.id, body: { amountMinor, month, scope: shownScope } });
  };

  return (
    <Drawer open={scope !== null} onOpenChange={(o) => !o && onClose()} repositionInputs={false}>
      <DrawerContent className="mx-auto w-full max-w-lg">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DrawerHeader className="text-left">
            <DrawerTitle>{m.amountTitle[shownScope](label)}</DrawerTitle>
            <DrawerDescription>{item.title}</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-3 px-4 pb-4">
            <Label htmlFor="monthly-amount" className="sr-only">
              {i18n.transaction.amount}
            </Label>
            <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-muted/60 px-4 py-3">
              <input
                id="monthly-amount"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value.replace(/[^\d.,\s]/g, ''));
                  setError(null);
                }}
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                autoFocus
                aria-invalid={!!error}
                aria-describedby="monthly-amount-hint"
                className="tabular w-full min-w-0 bg-transparent text-center text-4xl font-bold outline-none"
              />
              <span className="text-2xl font-semibold text-muted-foreground" aria-hidden>
                ₼
              </span>
            </div>
            {error && <p className="text-center text-sm text-destructive">{error}</p>}
            <p
              id="monthly-amount-hint"
              className={cn(
                'flex gap-2 rounded-xl p-3 text-sm',
                shownScope === 'all_months'
                  ? 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {shownScope === 'all_months' && (
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              )}
              {m.amountHint[shownScope]}
            </p>
          </div>
          <div className="pb-safe flex gap-2 border-t p-4">
            <Button type="button" variant="outline" className="h-12 flex-1" onClick={onClose}>
              {i18n.common.cancel}
            </Button>
            <Button type="submit" className="h-12 flex-1 font-semibold">
              {i18n.common.save}
            </Button>
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}

export function StopDialog({
  item,
  month,
  open,
  onClose,
}: {
  item: MonthlyItem;
  month: string;
  open: boolean;
  onClose: () => void;
}) {
  const i18n = useT();
  const m = i18n.monthly;
  const stop = useStopMonthlyItem();
  const label = monthLabel(month);
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.stopConfirmTitle}</AlertDialogTitle>
          <AlertDialogDescription>{m.stopConfirmText(label)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{i18n.common.cancel}</AlertDialogCancel>
          <Button
            className="min-h-11"
            onClick={() => {
              onClose();
              stop.mutate({ id: item.id, month, monthLabel: label });
            }}
          >
            {m.stopConfirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DeleteDialog({
  item,
  open,
  onClose,
  onDeleted,
}: {
  item: MonthlyItem;
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const i18n = useT();
  const m = i18n.monthly;
  const remove = useDeleteMonthlyItem();
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.deleteTitle(item.title)}</AlertDialogTitle>
          <AlertDialogDescription>{m.deleteText}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{i18n.common.cancel}</AlertDialogCancel>
          <Button
            className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
            onClick={() => {
              onClose();
              remove.mutate(item.id, { onSuccess: onDeleted });
            }}
          >
            {m.deleteConfirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

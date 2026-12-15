'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2, X } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Controller, useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import { z } from 'zod';
import {
  DESCRIPTION_MAX_LENGTH,
  MONTHLY_ITEM_TITLE_MAX_LENGTH,
  MONTH_KEY_REGEX,
  currentMonthKey,
  dayKeyOf,
  timeKeyOf,
  effectiveIsEssential,
  isDateKey,
  isTimeKey,
  minorToDecimalString,
  parseAmountToMinor,
  parseMonthKey,
  todayKey,
  type Category,
  type Transaction,
  type TransactionType,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { Segmented } from '@/components/common/segmented';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerNested,
  DrawerTitle,
} from '@/components/ui/drawer';
import { CategoryEditor } from '@/components/categories/category-editor';
import { timeForBody } from '@/lib/transaction-cache';
import { useCreateCategory } from '@/lib/category-mutations';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { getLocale, getT, useT } from '@/lib/i18n';
import { useCreateMonthlyItem } from '@/lib/monthly-mutations';
import { useCategories, useUser } from '@/lib/queries';
import {
  useCreateTransaction,
  useDeleteTransaction,
  useUpdateTransaction,
} from '@/lib/transaction-mutations';
import { cn } from '@/lib/utils';
import { DateField } from './date-field';
import { MonthField } from './month-field';

// ---- Context: lets the FAB and list rows open the sheet --------------------------------

interface OpenNewOptions {
  /** Expense (default) or income. Income is always month-based. */
  type?: TransactionType;
  /** Start an expense as a fixed monthly expense ("Aylıq sabit xərc"). */
  fixed?: boolean;
  /** Month preselected in month-based forms (defaults to the current month). */
  month?: string;
}

interface TransactionSheetApi {
  openNew: (options?: OpenNewOptions) => void;
  /** Edits a day-level expense. */
  openEdit: (transaction: Transaction) => void;
}

const TransactionSheetContext = createContext<TransactionSheetApi | null>(null);

export function useTransactionSheet(): TransactionSheetApi {
  const ctx = useContext(TransactionSheetContext);
  if (!ctx) throw new Error('useTransactionSheet must be used inside <TransactionSheetProvider>');
  return ctx;
}

export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  const t = useT().transaction;
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [options, setOptions] = useState<OpenNewOptions>({});
  const [title, setTitle] = useState<string>(t.newTitle);
  // Changes on every open so the form remounts with fresh defaults.
  const [session, setSession] = useState(0);

  const api = useMemo<TransactionSheetApi>(
    () => ({
      openNew: (opts = {}) => {
        setEditing(null);
        setOptions(opts);
        setSession((s) => s + 1);
        setOpen(true);
      },
      openEdit: (tx) => {
        setEditing(tx);
        setOptions({});
        setSession((s) => s + 1);
        setOpen(true);
      },
    }),
    [],
  );
  useBackToClose(open, () => setOpen(false));
  const close = () => setOpen(false);

  return (
    <TransactionSheetContext.Provider value={api}>
      {children}
      <Drawer open={open} onOpenChange={setOpen} repositionInputs={false}>
        <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-lg">
          <DrawerHeader className="pb-2 text-left">
            <DrawerTitle className="text-lg">{editing ? t.editTitle : title}</DrawerTitle>
            <DrawerDescription className="sr-only">{t.amount}</DrawerDescription>
          </DrawerHeader>
          {open &&
            (editing ? (
              <DailyExpenseForm key={session} transaction={editing} onDone={close} />
            ) : (
              <NewEntry key={session} options={options} onTitle={setTitle} onDone={close} />
            ))}
        </DrawerContent>
      </Drawer>
    </TransactionSheetContext.Provider>
  );
}

// ---- New entry: Xərc / Gəlir, and for expenses "Aylıq sabit xərc" ------------------------

function NewEntry({
  options,
  onTitle,
  onDone,
}: {
  options: OpenNewOptions;
  onTitle: (title: string) => void;
  onDone: () => void;
}) {
  const t = useT().transaction;
  const [type, setType] = useState<TransactionType>(options.type ?? 'EXPENSE');
  const [fixed, setFixed] = useState(options.fixed ?? false);
  const monthBased = type === 'INCOME' || fixed;

  useEffect(() => {
    onTitle(type === 'INCOME' ? t.newIncomeTitle : fixed ? t.newFixedTitle : t.newTitle);
  }, [type, fixed, onTitle, t]);

  const header = (
    <div className="space-y-3">
      <Segmented
        label={t.type}
        value={type}
        onChange={setType}
        options={[
          { value: 'EXPENSE', label: t.typeExpense },
          { value: 'INCOME', label: t.typeIncome },
        ]}
      />
      {type === 'EXPENSE' && (
        <SwitchRow
          id="fixed-expense"
          label={t.fixed}
          hint={t.fixedHint}
          checked={fixed}
          onCheckedChange={setFixed}
        />
      )}
    </div>
  );

  return monthBased ? (
    <MonthlyItemForm
      key={type}
      type={type}
      initialMonth={options.month}
      header={header}
      onDone={onDone}
    />
  ) : (
    <DailyExpenseForm transaction={null} header={header} onDone={onDone} />
  );
}

// ---- Shared pieces ----------------------------------------------------------------------

/** Accent per mode: expense is neutral, income is green. */
const ACCENT: Record<TransactionType, { submit: string; sign: string; signClass: string }> = {
  EXPENSE: {
    submit: 'bg-foreground text-background hover:bg-foreground/90',
    sign: '−',
    signClass: 'text-muted-foreground',
  },
  INCOME: {
    submit:
      'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400',
    sign: '+',
    signClass: 'text-emerald-700 dark:text-emerald-400',
  },
};

/** Amount for the input: "12,50" (az, ru) or "12.50" (en); both are accepted when typed. */
const toInputAmount = (minor: number) =>
  getLocale() === 'en'
    ? minorToDecimalString(minor)
    : minorToDecimalString(minor).replace('.', ',');
/** Validation messages are looked up when shown, in the current language. */
const vt = () => getT().transaction.validation;
const amountSchema = z
  .string()
  .refine((s) => parseAmountToMinor(s) !== null, { error: () => vt().amountInvalid });

function AmountField({
  type,
  field,
  inputRef,
  error,
}: {
  type: TransactionType;
  field: UseFormRegisterReturn<'amount'>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  error?: string;
}) {
  const t = useT().transaction;
  const accent = ACCENT[type];
  return (
    <div>
      <Label htmlFor="amount" className="sr-only">
        {t.amount}
      </Label>
      <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-muted/60 px-4 py-3">
        <span className={cn('text-4xl font-semibold', accent.signClass)} aria-hidden>
          {accent.sign}
        </span>
        <input
          id="amount"
          {...field}
          ref={(el) => {
            field.ref(el);
            inputRef.current = el;
          }}
          onChange={(e) => {
            e.target.value = e.target.value.replace(/[^\d.,\s]/g, '');
            void field.onChange(e);
          }}
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          placeholder={t.amountPlaceholder}
          aria-invalid={!!error}
          aria-describedby={error ? 'amount-error' : undefined}
          className="tabular w-full min-w-0 bg-transparent text-center text-5xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/50 focus-visible:outline-none"
        />
        <span className="text-3xl font-semibold text-muted-foreground" aria-hidden>
          ₼
        </span>
      </div>
      {error && (
        <p id="amount-error" className="mt-1.5 text-center text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Focus the amount right away (after the drawer's open animation starts). */
function useFocusOnOpen(ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const timer = setTimeout(() => ref.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [ref]);
}

function SwitchRow({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border p-3">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-1"
      />
    </div>
  );
}

function CategoryField({
  type,
  categories,
  value,
  onChange,
  error,
}: {
  type: TransactionType;
  categories: Category[];
  value: string;
  onChange: (id: string, created?: Category) => void;
  error?: string;
}) {
  const t = useT().transaction;
  const [creating, setCreating] = useState(false);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{t.category}</legend>
      <CategoryGrid
        categories={categories}
        value={value}
        onChange={onChange}
        onAdd={() => setCreating(true)}
      />
      {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}
      <NewCategoryDrawer
        type={type}
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(category) => {
          setCreating(false);
          onChange(category.id, category);
        }}
      />
    </fieldset>
  );
}

/** "+ Yeni kateqoriya" from the picker: the category form on top of the sheet. */
function NewCategoryDrawer({
  type,
  open,
  onClose,
  onCreated,
}: {
  type: TransactionType;
  open: boolean;
  onClose: () => void;
  onCreated: (category: Category) => void;
}) {
  const t = useT().categories;
  const create = useCreateCategory();
  return (
    <DrawerNested open={open} onOpenChange={(o) => !o && onClose()} repositionInputs={false}>
      <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-lg">
        <DrawerHeader className="text-left">
          <DrawerTitle>{type === 'INCOME' ? t.newIncomeTitle : t.newTitle}</DrawerTitle>
          <DrawerDescription className="sr-only">{t.subtitle}</DrawerDescription>
        </DrawerHeader>
        {open && (
          <CategoryEditor
            category={null}
            type={type}
            saving={create.isPending}
            onSubmit={(body) => create.mutate({ ...body, type }, { onSuccess: onCreated })}
          />
        )}
      </DrawerContent>
    </DrawerNested>
  );
}

function SubmitBar({
  type,
  label,
  onDelete,
}: {
  type: TransactionType;
  label: string;
  onDelete?: () => void;
}) {
  const i18n = useT();
  return (
    <div className="pb-safe flex gap-2 border-t bg-popover p-4">
      {onDelete && (
        <Button
          type="button"
          variant="outline"
          className="size-12 shrink-0 text-destructive"
          aria-label={i18n.common.delete}
          onClick={onDelete}
        >
          <Trash2 className="size-5" aria-hidden />
        </Button>
      )}
      <Button
        type="submit"
        className={cn('h-12 flex-1 text-base font-semibold', ACCENT[type].submit)}
      >
        {label}
      </Button>
    </div>
  );
}

const lastCategoryKey = (type: TransactionType) => `xercler:last-category:${type}`;

function lastCategory(type: TransactionType, pickable: Category[]): string {
  const last =
    typeof window !== 'undefined' ? window.localStorage.getItem(lastCategoryKey(type)) : null;
  return pickable.some((c) => c.id === last) ? (last ?? '') : '';
}

// ---- Day-level expense ------------------------------------------------------------------

function makeDailySchema(today: string) {
  return z.object({
    amount: amountSchema,
    categoryId: z.string().min(1, { error: () => vt().categoryRequired }),
    description: z.string().max(DESCRIPTION_MAX_LENGTH, {
      error: () => vt().descriptionTooLong(DESCRIPTION_MAX_LENGTH),
    }),
    isEssential: z.boolean(),
    date: z
      .string()
      .refine(isDateKey, { error: () => vt().dateInvalid })
      .refine((d) => d <= today, { error: () => vt().dateInFuture }),
    /** Only for an earlier day; empty = 00:00. */
    time: z.string().refine((v) => v === '' || isTimeKey(v), { error: () => vt().timeInvalid }),
  });
}
type DailyValues = z.infer<ReturnType<typeof makeDailySchema>>;

function DailyExpenseForm({
  transaction,
  header,
  onDone,
}: {
  transaction: Transaction | null;
  header?: ReactNode;
  onDone: () => void;
}) {
  const i18n = useT();
  const t = i18n.transaction;
  const { timezone } = useUser();
  const { data: categories = [] } = useCategories();
  const createMutation = useCreateTransaction();
  const updateMutation = useUpdateTransaction();
  const deleteMutation = useDeleteTransaction();
  const amountRef = useRef<HTMLInputElement | null>(null);
  useFocusOnOpen(amountRef);

  const today = todayKey(timezone);
  const schema = useMemo(() => makeDailySchema(today), [today]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  // Archived categories are hidden from the picker — except the one this expense uses.
  const pickable = useMemo(
    () =>
      categories.filter(
        (c) => c.type === 'EXPENSE' && (!c.isArchived || c.id === transaction?.categoryId),
      ),
    [categories, transaction?.categoryId],
  );

  // The edited expense's own day and time, to tell whether the user changed them.
  const original = useMemo(
    () =>
      transaction
        ? {
            date: dayKeyOf(new Date(transaction.spentAt), timezone),
            time: timeKeyOf(new Date(transaction.spentAt), timezone),
          }
        : null,
    [transaction, timezone],
  );
  const form = useForm<DailyValues>({
    resolver: zodResolver(schema),
    defaultValues: (() => {
      const categoryId = transaction?.categoryId ?? lastCategory('EXPENSE', pickable);
      const categoryEssential = categoryById.get(categoryId)?.isEssential ?? false;
      return {
        amount: transaction ? toInputAmount(transaction.amountMinor) : '',
        categoryId,
        description: transaction?.description ?? '',
        isEssential: transaction
          ? effectiveIsEssential(transaction.isEssential, categoryEssential)
          : categoryEssential,
        date: original?.date ?? today,
        // Editing: the expense's own time (shown only when its day isn't today).
        time: original?.time ?? '',
      };
    })(),
  });
  const { errors } = form.formState;
  const description = useWatch({ control: form.control, name: 'description' });
  const date = useWatch({ control: form.control, name: 'date' });
  // The time field is offered for an earlier day only; today uses the current time.
  const pastDay = date < today;
  const timeValue = useWatch({ control: form.control, name: 'time' });

  // `created`: a category just added from the picker (not in the cached list yet).
  const pickCategory = (id: string, created?: Category) => {
    form.setValue('categoryId', id, { shouldValidate: true });
    // Pre-fill from the category; the switch can still change it for this one expense.
    form.setValue('isEssential', (created ?? categoryById.get(id))?.isEssential ?? false);
  };

  const onSubmit = form.handleSubmit((values) => {
    const category = categoryById.get(values.categoryId);
    // Store an override only when it differs from the category's own value.
    const isEssential =
      values.isEssential !== (category?.isEssential ?? false) ? values.isEssential : null;
    const body = {
      amountMinor: parseAmountToMinor(values.amount)!,
      categoryId: values.categoryId,
      description: values.description.trim() || null,
      isEssential,
      date: values.date,
      ...timeForBody(values, original, today),
    };
    window.localStorage.setItem(lastCategoryKey('EXPENSE'), values.categoryId);
    onDone(); // close immediately — the list updates optimistically
    if (transaction) updateMutation.mutate({ before: transaction, body });
    else createMutation.mutate(body);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {header}
        <AmountField
          type="EXPENSE"
          field={form.register('amount')}
          inputRef={amountRef}
          error={errors.amount?.message}
        />

        <Controller
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <CategoryField
              type="EXPENSE"
              categories={pickable}
              value={field.value}
              onChange={pickCategory}
              error={errors.categoryId?.message}
            />
          )}
        />

        <Controller
          control={form.control}
          name="isEssential"
          render={({ field }) => (
            <SwitchRow
              id="is-essential"
              label={t.essential}
              hint={t.essentialHint}
              checked={field.value}
              onCheckedChange={field.onChange}
            />
          )}
        />

        {/* Description */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="description">
              {t.description}{' '}
              <span className="font-normal text-muted-foreground">({i18n.common.optional})</span>
            </Label>
            {description.length >= COUNTER_FROM && (
              <span
                id="description-counter"
                className={cn(
                  'tabular text-xs',
                  description.length >= DESCRIPTION_MAX_LENGTH
                    ? 'font-medium text-destructive'
                    : 'text-muted-foreground',
                )}
              >
                <span aria-hidden>
                  {t.descriptionCounter(description.length, DESCRIPTION_MAX_LENGTH)}
                </span>
                <span className="sr-only">
                  {t.descriptionCounterLabel(DESCRIPTION_MAX_LENGTH - description.length)}
                </span>
              </span>
            )}
          </div>
          <Controller
            control={form.control}
            name="description"
            render={({ field }) => (
              <AutoGrowTextarea
                id="description"
                ref={field.ref}
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                maxLength={DESCRIPTION_MAX_LENGTH}
                placeholder={t.descriptionPlaceholder}
                aria-invalid={!!errors.description}
                aria-describedby={
                  description.length >= COUNTER_FROM ? 'description-counter' : undefined
                }
              />
            )}
          />
          {errors.description && (
            <p className="text-sm text-destructive">{errors.description.message}</p>
          )}
        </div>

        {/* Date */}
        <div className="space-y-2">
          <Label htmlFor="date">{t.date}</Label>
          <Controller
            control={form.control}
            name="date"
            render={({ field }) => (
              <DateField
                id="date"
                value={field.value}
                onChange={(key) => form.setValue('date', key, { shouldValidate: true })}
                timeZone={timezone}
                invalid={!!errors.date}
                describedBy={errors.date ? 'date-error' : undefined}
              />
            )}
          />
          {errors.date && (
            <p id="date-error" className="text-sm text-destructive">
              {errors.date.message}
            </p>
          )}
        </div>

        {pastDay && (
          <div className="space-y-2">
            <Label htmlFor="time">
              {t.time}{' '}
              <span className="font-normal text-muted-foreground">({i18n.common.optional})</span>
            </Label>
            <div className="flex gap-2">
              <Input
                id="time"
                type="time"
                step={60}
                {...form.register('time')}
                aria-invalid={!!errors.time}
                aria-describedby={errors.time ? 'time-hint time-error' : 'time-hint'}
                className="h-11 flex-1 text-base md:text-sm"
              />
              {timeValue !== '' && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={t.clearTime}
                  onClick={() => form.setValue('time', '', { shouldDirty: true })}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            <p id="time-hint" className="text-xs text-muted-foreground">
              {t.timeHint}
            </p>
            {errors.time && (
              <p id="time-error" className="text-sm text-destructive">
                {errors.time.message}
              </p>
            )}
          </div>
        )}
      </div>

      <SubmitBar
        type="EXPENSE"
        label={transaction ? t.save : t.add}
        onDelete={
          transaction
            ? () => {
                onDone();
                deleteMutation.mutate(transaction);
              }
            : undefined
        }
      />
    </form>
  );
}

// ---- Month-based income / fixed expense -------------------------------------------------

const monthSchema = z.string().regex(MONTH_KEY_REGEX, { error: () => vt().dateInvalid });
const monthlySchema = z
  .object({
    amount: amountSchema,
    categoryId: z.string().min(1, { error: () => vt().categoryRequired }),
    title: z
      .string()
      .trim()
      .min(1, { error: () => vt().titleRequired })
      .max(MONTHLY_ITEM_TITLE_MAX_LENGTH, {
        error: () => vt().titleTooLong(MONTHLY_ITEM_TITLE_MAX_LENGTH),
      }),
    startMonth: monthSchema,
    recurring: z.boolean(),
    endMonth: monthSchema.nullable(),
    isEssential: z.boolean(),
  })
  .refine((x) => !x.recurring || x.endMonth === null || x.endMonth >= x.startMonth, {
    path: ['endMonth'],
    error: () => vt().endBeforeStart,
  });
type MonthlyValues = z.infer<typeof monthlySchema>;

function MonthlyItemForm({
  type,
  initialMonth,
  header,
  onDone,
}: {
  type: TransactionType;
  initialMonth?: string;
  header: ReactNode;
  onDone: () => void;
}) {
  const i18n = useT();
  const t = i18n.transaction;
  const { timezone } = useUser();
  const { data: categories = [] } = useCategories();
  const createMutation = useCreateMonthlyItem();
  const amountRef = useRef<HTMLInputElement | null>(null);
  useFocusOnOpen(amountRef);

  const current = currentMonthKey(timezone);
  const currentYear = parseMonthKey(current).year;
  const pickable = useMemo(
    () => categories.filter((c) => c.type === type && !c.isArchived),
    [categories, type],
  );
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const form = useForm<MonthlyValues>({
    resolver: zodResolver(monthlySchema),
    defaultValues: (() => {
      const categoryId = lastCategory(type, pickable);
      return {
        amount: '',
        categoryId,
        // Suggest the category's name as the title ("Maaş"); the user can change it.
        title: categoryById.get(categoryId)?.name ?? '',
        startMonth: initialMonth ?? current,
        recurring: true,
        endMonth: null,
        isEssential: type === 'EXPENSE',
      };
    })(),
  });
  const { errors } = form.formState;
  const [recurring, startMonth] = useWatch({
    control: form.control,
    name: ['recurring', 'startMonth'],
  });

  // `created`: a category just added from the picker (not in the cached list yet).
  const pickCategory = (id: string, created?: Category) => {
    const previous = categoryById.get(form.getValues('categoryId'))?.name ?? '';
    const title = form.getValues('title').trim();
    form.setValue('categoryId', id, { shouldValidate: true });
    // Keep a title the user typed; otherwise follow the category's name.
    if (!title || title === previous) {
      form.setValue('title', (created ?? categoryById.get(id))?.name ?? '', {
        shouldValidate: !!title,
      });
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    window.localStorage.setItem(lastCategoryKey(type), values.categoryId);
    onDone();
    createMutation.mutate({
      type,
      categoryId: values.categoryId,
      title: values.title.trim(),
      amountMinor: parseAmountToMinor(values.amount)!,
      startMonth: values.startMonth,
      recurring: values.recurring,
      endMonth: values.recurring ? values.endMonth : null,
      isEssential: type === 'EXPENSE' ? values.isEssential : false,
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {header}
        <AmountField
          type={type}
          field={form.register('amount')}
          inputRef={amountRef}
          error={errors.amount?.message}
        />

        <Controller
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <CategoryField
              type={type}
              categories={pickable}
              value={field.value}
              onChange={pickCategory}
              error={errors.categoryId?.message}
            />
          )}
        />

        <div className="space-y-2">
          <Label htmlFor="monthly-title">{t.title}</Label>
          <Input
            id="monthly-title"
            maxLength={MONTHLY_ITEM_TITLE_MAX_LENGTH}
            autoComplete="off"
            placeholder={type === 'INCOME' ? t.incomeTitlePlaceholder : t.fixedTitlePlaceholder}
            aria-invalid={!!errors.title}
            className="h-11 text-base md:text-sm"
            {...form.register('title')}
          />
          {errors.title && <p className="text-sm text-destructive">{errors.title.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="monthly-start">{t.month}</Label>
          <Controller
            control={form.control}
            name="startMonth"
            render={({ field }) => (
              <MonthField
                id="monthly-start"
                label={t.month}
                value={field.value}
                onChange={(m) => m && field.onChange(m)}
                years={[currentYear - 10, currentYear + 5]}
                describedBy="monthly-start-hint"
              />
            )}
          />
          <p id="monthly-start-hint" className="text-xs text-muted-foreground">
            {t.monthHint}
          </p>
        </div>

        <Controller
          control={form.control}
          name="recurring"
          render={({ field }) => (
            <SwitchRow
              id="monthly-recurring"
              label={t.recurring}
              hint={t.recurringHint}
              checked={field.value}
              onCheckedChange={field.onChange}
            />
          )}
        />

        {recurring && (
          <div className="space-y-2">
            <Label htmlFor="monthly-end">
              {t.endMonth}{' '}
              <span className="font-normal text-muted-foreground">({i18n.common.optional})</span>
            </Label>
            <Controller
              control={form.control}
              name="endMonth"
              render={({ field }) => (
                <MonthField
                  id="monthly-end"
                  label={t.endMonth}
                  value={field.value}
                  onChange={(m) => form.setValue('endMonth', m, { shouldValidate: true })}
                  allowEmpty
                  fallback={startMonth}
                  years={[parseMonthKey(startMonth).year, currentYear + 30]}
                  invalid={!!errors.endMonth}
                  describedBy="monthly-end-hint"
                />
              )}
            />
            <p id="monthly-end-hint" className="text-xs text-muted-foreground">
              {t.endMonthHint}
            </p>
            {errors.endMonth && (
              <p className="text-sm text-destructive">{errors.endMonth.message}</p>
            )}
          </div>
        )}

        {type === 'EXPENSE' && (
          <Controller
            control={form.control}
            name="isEssential"
            render={({ field }) => (
              <SwitchRow
                id="monthly-essential"
                label={i18n.monthly.essential}
                hint={i18n.monthly.essentialHint}
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            )}
          />
        )}
      </div>

      <SubmitBar type={type} label={t.add} />
    </form>
  );
}

// ---- Bits -------------------------------------------------------------------------------

/** Show the "430/500" counter from this length on. */
const COUNTER_FROM = Math.floor(DESCRIPTION_MAX_LENGTH * 0.8);

/** Textarea that starts at 2 rows, grows with its content up to 4 rows, then scrolls. */
function AutoGrowTextarea({
  ref,
  value,
  ...props
}: ComponentProps<'textarea'> & { value: string }) {
  const inner = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const cs = window.getComputedStyle(el);
    const line = parseFloat(cs.lineHeight);
    const borders = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const chrome = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + borders;
    const min = line * 2 + chrome;
    const max = line * 4 + chrome;
    el.style.height = 'auto';
    const needed = el.scrollHeight + borders;
    el.style.height = `${Math.min(Math.max(needed, min), max)}px`;
    el.style.overflowY = needed > max ? 'auto' : 'hidden';
  }, [value]);

  return (
    <Textarea
      {...props}
      ref={(el) => {
        inner.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      value={value}
      rows={2}
      autoComplete="off"
      className="field-sizing-fixed min-h-0 resize-none text-base leading-6 md:text-base"
    />
  );
}

export function CategoryGrid({
  categories,
  value,
  onChange,
  onAdd,
}: {
  categories: Category[];
  value: string;
  onChange: (id: string) => void;
  /** Shows a "+ Yeni kateqoriya" tile at the end. */
  onAdd?: () => void;
}) {
  const i18n = useT();
  const t = i18n.transaction;
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
      {categories.map((c) => {
        const selected = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(c.id)}
            className={cn(
              'relative flex min-h-[76px] flex-col items-center justify-start gap-1 rounded-xl border-2 px-1 py-2 text-center transition-colors',
              selected ? 'bg-accent' : 'border-transparent hover:bg-muted',
            )}
            style={selected ? { borderColor: c.color } : undefined}
          >
            <CategoryAvatar avatar={c.avatar} color={c.color} />
            <span className="line-clamp-2 text-[11px] leading-tight font-medium">
              {c.name}
              {c.isArchived && (
                <span className="block text-muted-foreground">({t.archivedCategory})</span>
              )}
            </span>
            {c.isEssential && <EssentialBadge className="absolute top-1 right-1" />}
          </button>
        );
      })}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-[76px] flex-col items-center justify-start gap-1 rounded-xl border-2 border-dashed border-muted-foreground/30 px-1 py-2 text-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-muted">
            <Plus className="size-5" aria-hidden />
          </span>
          <span className="line-clamp-2 text-[11px] leading-tight font-medium">
            {i18n.categories.add}
          </span>
        </button>
      )}
    </div>
  );
}

import {
  MAX_MONTHLY_ITEMS,
  currentMonthKey,
  endMonthWhenStopped,
  isRecurringItem,
  isWithinPeriod,
  minorToDecimalString,
  resolveMonthlyItem,
  versionAmountFor,
  type CreateMonthlyItemBody,
  type MonthlyItem,
  type MonthlyItemInMonth,
  type SetMonthlyAmountBody,
  type TransactionType,
  type UpdateMonthlyItemBody,
} from '@expense/shared';
import type { Db } from '../../db.ts';
import type {
  MonthlyItem as ItemRow,
  MonthlyItemAmount as AmountRow,
  MonthlyItemOverride as OverrideRow,
} from '../../generated/prisma/client.ts';
import { Errors } from '../../lib/errors.ts';
import { CSV_BOM, csvRow } from '../transactions/csv.ts';

export type ItemWithHistory = ItemRow & { amounts: AmountRow[]; overrides: OverrideRow[] };

const withHistory = {
  amounts: { orderBy: { effectiveFrom: 'asc' } },
  overrides: { orderBy: { month: 'asc' } },
} as const;

const TYPE_LABEL: Record<TransactionType, string> = { EXPENSE: 'Sabit xərc', INCOME: 'Gəlir' };

/** The user's monthly items with full history (they are few; resolved in app code). */
export function loadMonthlyItems(db: Db, userId: string): Promise<ItemWithHistory[]> {
  return db.monthlyItem.findMany({
    where: { userId },
    include: withHistory,
    orderBy: [{ type: 'asc' }, { startMonth: 'asc' }, { createdAt: 'asc' }],
  });
}

export function toMonthlyItemDto(item: ItemWithHistory, currentMonth: string): MonthlyItem {
  const current = resolveMonthlyItem(item, currentMonth);
  return {
    id: item.id,
    type: item.type,
    categoryId: item.categoryId,
    title: item.title,
    isEssential: item.isEssential,
    startMonth: item.startMonth,
    endMonth: item.endMonth,
    isRecurring: isRecurringItem(item),
    amounts: item.amounts.map((a) => ({
      effectiveFrom: a.effectiveFrom,
      amountMinor: a.amountMinor,
    })),
    overrides: item.overrides.map((o) => ({
      month: o.month,
      amountMinor: o.amountMinor,
      isSkipped: o.isSkipped,
    })),
    currentAmountMinor:
      current?.amountMinor ??
      versionAmountFor(item.amounts, currentMonth) ??
      item.amounts.at(-1)?.amountMinor ??
      0,
    isActiveThisMonth: current?.counts ?? false,
    isEnded: item.endMonth !== null && item.endMonth < currentMonth,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export class MonthlyItemService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date,
  ) {}

  private async currentMonth(userId: string): Promise<string> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    if (!user) throw Errors.unauthorized();
    return currentMonthKey(user.timezone, this.now());
  }

  /** The item if it belongs to the user (always filtered by userId). */
  private async owned(userId: string, id: string): Promise<ItemWithHistory> {
    const item = await this.db.monthlyItem.findFirst({
      where: { id, userId },
      include: withHistory,
    });
    if (!item) throw Errors.monthlyItemNotFound();
    return item;
  }

  private async dto(userId: string, id: string): Promise<MonthlyItem> {
    return toMonthlyItemDto(await this.owned(userId, id), await this.currentMonth(userId));
  }

  /** A category the user owns, of the item's type; archived only if it's already the item's. */
  private async assertUsableCategory(
    userId: string,
    categoryId: string,
    type: TransactionType,
    allowArchivedId?: string,
  ) {
    const category = await this.db.category.findFirst({
      where: { id: categoryId, userId },
      select: { isArchived: true, type: true },
    });
    if (!category) throw Errors.categoryNotFound();
    if (category.type !== type) throw Errors.categoryTypeMismatch();
    if (category.isArchived && categoryId !== allowArchivedId) throw Errors.categoryArchived();
  }

  async list(userId: string): Promise<MonthlyItem[]> {
    const [items, current] = await Promise.all([
      loadMonthlyItems(this.db, userId),
      this.currentMonth(userId),
    ]);
    return items.map((i) => toMonthlyItemDto(i, current));
  }

  /** Items whose period contains `month`, with the month's resolved amount (skips included). */
  async listForMonth(userId: string, month: string): Promise<MonthlyItemInMonth[]> {
    const [items, current] = await Promise.all([
      loadMonthlyItems(this.db, userId),
      this.currentMonth(userId),
    ]);
    return items.flatMap((item) => {
      const r = resolveMonthlyItem(item, month);
      if (!r) return [];
      return [
        {
          ...toMonthlyItemDto(item, current),
          month,
          amountMinor: r.amountMinor,
          isOverridden: r.isOverridden,
          isSkipped: r.isSkipped,
        },
      ];
    });
  }

  async create(userId: string, body: CreateMonthlyItemBody): Promise<MonthlyItem> {
    await this.assertUsableCategory(userId, body.categoryId, body.type);
    const count = await this.db.monthlyItem.count({ where: { userId } });
    if (count >= MAX_MONTHLY_ITEMS) throw Errors.monthlyItemLimit(MAX_MONTHLY_ITEMS);

    const recurring = body.recurring ?? true;
    const endMonth = recurring ? (body.endMonth ?? null) : body.startMonth;
    if (endMonth !== null && endMonth < body.startMonth) throw Errors.endBeforeStart();

    const row = await this.db.monthlyItem.create({
      data: {
        userId,
        type: body.type,
        categoryId: body.categoryId,
        title: body.title.trim(),
        // Fixed expenses are essential unless said otherwise; income never is.
        isEssential: body.type === 'EXPENSE' && (body.isEssential ?? true),
        startMonth: body.startMonth,
        endMonth,
        amounts: {
          create: { effectiveFrom: body.startMonth, amountMinor: body.amountMinor },
        },
      },
    });
    return this.dto(userId, row.id);
  }

  async update(userId: string, id: string, body: UpdateMonthlyItemBody): Promise<MonthlyItem> {
    const item = await this.owned(userId, id);
    if (body.categoryId !== undefined && body.categoryId !== item.categoryId) {
      await this.assertUsableCategory(userId, body.categoryId, item.type, item.categoryId);
    }
    if (item.type === 'INCOME' && body.isEssential) {
      throw Errors.validation({ isEssential: 'Gəlir əsas xərc kimi qeyd oluna bilməz' });
    }
    if (body.endMonth != null && body.endMonth < item.startMonth) throw Errors.endBeforeStart();

    await this.db.monthlyItem.update({
      where: { id, userId },
      data: {
        title: body.title?.trim(),
        categoryId: body.categoryId,
        isEssential: item.type === 'EXPENSE' ? body.isEssential : undefined,
        endMonth: body.endMonth,
      },
    });
    return this.dto(userId, id);
  }

  /**
   * Changes the amount:
   *  - only_this_month: an override for `month`;
   *  - from_this_month: a version from `month` on (earlier months unchanged; later
   *    versions are replaced, and this month's amount override is cleared);
   *  - all_months: the whole history becomes one version from startMonth (amount
   *    overrides are cleared too; skipped months stay skipped).
   */
  async setAmount(userId: string, id: string, body: SetMonthlyAmountBody): Promise<MonthlyItem> {
    const item = await this.owned(userId, id);
    const { month, amountMinor, scope } = body;
    if (scope !== 'all_months' && !isWithinPeriod(item, month)) throw Errors.monthOutOfRange();

    await this.db.$transaction(async (tx) => {
      if (scope === 'only_this_month') {
        await tx.monthlyItemOverride.upsert({
          where: { monthlyItemId_month: { monthlyItemId: id, month } },
          create: { monthlyItemId: id, month, amountMinor, isSkipped: false },
          update: { amountMinor, isSkipped: false },
        });
      } else if (scope === 'from_this_month') {
        await tx.monthlyItemAmount.deleteMany({
          where: { monthlyItemId: id, effectiveFrom: { gte: month } },
        });
        await tx.monthlyItemAmount.create({
          data: { monthlyItemId: id, effectiveFrom: month, amountMinor },
        });
        await this.clearAmountOverrides(tx, id, { month });
      } else {
        await tx.monthlyItemAmount.deleteMany({ where: { monthlyItemId: id } });
        await tx.monthlyItemAmount.create({
          data: { monthlyItemId: id, effectiveFrom: item.startMonth, amountMinor },
        });
        await this.clearAmountOverrides(tx, id, {});
      }
      await tx.monthlyItem.update({ where: { id }, data: { updatedAt: this.now() } });
    });
    return this.dto(userId, id);
  }

  /** Removes amount overrides (all, or one month's); skipped months stay skipped. */
  private async clearAmountOverrides(
    tx: Parameters<Parameters<Db['$transaction']>[0]>[0],
    monthlyItemId: string,
    where: { month?: string },
  ) {
    await tx.monthlyItemOverride.deleteMany({
      where: { monthlyItemId, ...where, isSkipped: false },
    });
    await tx.monthlyItemOverride.updateMany({
      where: { monthlyItemId, ...where, isSkipped: true },
      data: { amountMinor: null },
    });
  }

  async skip(userId: string, id: string, month: string): Promise<MonthlyItem> {
    const item = await this.owned(userId, id);
    if (!isWithinPeriod(item, month)) throw Errors.monthOutOfRange();
    await this.db.monthlyItemOverride.upsert({
      where: { monthlyItemId_month: { monthlyItemId: id, month } },
      create: { monthlyItemId: id, month, isSkipped: true },
      update: { isSkipped: true },
    });
    return this.dto(userId, id);
  }

  async unskip(userId: string, id: string, month: string): Promise<MonthlyItem> {
    await this.owned(userId, id);
    await this.db.$transaction([
      // An override that only skipped the month disappears; an amount override stays.
      this.db.monthlyItemOverride.deleteMany({
        where: { monthlyItemId: id, month, amountMinor: null },
      }),
      this.db.monthlyItemOverride.updateMany({
        where: { monthlyItemId: id, month },
        data: { isSkipped: false },
      }),
    ]);
    return this.dto(userId, id);
  }

  /** Stops the item from `month` on (endMonth = the month before). */
  async stop(userId: string, id: string, month: string): Promise<MonthlyItem> {
    const item = await this.owned(userId, id);
    const endMonth = endMonthWhenStopped(item, month);
    if (endMonth === null) throw Errors.stopBeforeStart();
    await this.db.monthlyItem.update({ where: { id, userId }, data: { endMonth } });
    return this.dto(userId, id);
  }

  /** Deletes the item with its whole history (past months change too). */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.db.monthlyItem.deleteMany({ where: { id, userId } });
    if (count === 0) throw Errors.monthlyItemNotFound();
  }

  /** Every item as CSV: one row per item, amount history in one column. */
  async exportCsv(userId: string): Promise<string> {
    const items = await this.db.monthlyItem.findMany({
      where: { userId },
      include: { ...withHistory, category: { select: { name: true } } },
      orderBy: [{ type: 'asc' }, { startMonth: 'asc' }, { createdAt: 'asc' }],
    });
    const lines = [
      csvRow([
        'Ad',
        'Növ',
        'Kateqoriya',
        'Əsas xərc',
        'Başlanğıc ayı',
        'Bitmə ayı',
        'Məbləğ tarixçəsi (AZN)',
        'İstisnalar',
      ]),
    ];
    for (const i of items) {
      lines.push(
        csvRow([
          i.title,
          TYPE_LABEL[i.type],
          i.category.name,
          i.type === 'EXPENSE' ? (i.isEssential ? 'Bəli' : 'Xeyr') : '',
          i.startMonth,
          i.endMonth ?? '',
          i.amounts
            .map((a) => `${a.effectiveFrom}: ${minorToDecimalString(a.amountMinor)}`)
            .join('; '),
          i.overrides
            .map((o) =>
              o.isSkipped
                ? `${o.month}: ləğv edilib`
                : `${o.month}: ${minorToDecimalString(o.amountMinor ?? 0)}`,
            )
            .join('; '),
        ]),
      );
    }
    return CSV_BOM + lines.join('\r\n') + '\r\n';
  }
}

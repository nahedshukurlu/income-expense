import {
  TRANSACTIONS_PAGE_SIZE,
  dayKeyOf,
  minorToDecimalString,
  monthRange,
  resolveSpentAt,
  todayKey,
  type CreateTransactionBody,
  type ListTransactionsQuery,
  type Transaction,
  type TransactionPage,
  type UpdateTransactionBody,
} from '@expense/shared';
import { TZDate } from '@date-fns/tz';
import type { Db } from '../../db.ts';
import type { Prisma, Transaction as TransactionRow } from '../../generated/prisma/client.ts';
import { Errors } from '../../lib/errors.ts';
import { CSV_BOM, csvRow } from './csv.ts';
import { decodeCursor, encodeCursor } from './cursor.ts';

export function toTransactionDto(t: TransactionRow): Transaction {
  return {
    id: t.id,
    categoryId: t.categoryId,
    amountMinor: t.amountMinor,
    description: t.description,
    isEssential: t.isEssential,
    spentAt: t.spentAt.toISOString(),
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

/** Prisma filter for expenses whose *effective* essential flag equals `essential`. */
export function essentialWhere(essential: boolean): Prisma.TransactionWhereInput {
  return {
    OR: [{ isEssential: essential }, { isEssential: null, category: { isEssential: essential } }],
  };
}

export class TransactionService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date,
  ) {}

  /** Transactions can't be dated in the future (in the user's timezone). */
  /** `spentAt` for a day and optional time; a time later than now is rejected. */
  private spentAtFor(day: string, timezone: string, time?: string): Date {
    const now = this.now();
    const spentAt = resolveSpentAt(day, timezone, now, time);
    if (spentAt.getTime() > now.getTime()) throw Errors.futureDate();
    return spentAt;
  }

  private assertNotFuture(dateKey: string, timezone: string): void {
    if (dateKey > todayKey(timezone, this.now())) throw Errors.futureDate();
  }

  private async timezoneOf(userId: string): Promise<string> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    if (!user) throw Errors.unauthorized();
    return user.timezone;
  }

  /**
   * An expense category the user owns. Archived categories are only allowed when
   * `allowArchivedId` matches (an existing transaction keeps its archived category).
   */
  private async assertUsableCategory(userId: string, categoryId: string, allowArchivedId?: string) {
    const category = await this.db.category.findFirst({
      where: { id: categoryId, userId },
      select: { isArchived: true, type: true },
    });
    if (!category) throw Errors.categoryNotFound();
    if (category.type !== 'EXPENSE') throw Errors.categoryTypeMismatch();
    if (category.isArchived && categoryId !== allowArchivedId) throw Errors.categoryArchived();
  }

  async list(userId: string, query: ListTransactionsQuery): Promise<TransactionPage> {
    const and: Prisma.TransactionWhereInput[] = [];
    const where: Prisma.TransactionWhereInput = { userId, AND: and };
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.essential !== undefined) and.push(essentialWhere(query.essential));
    if (query.month) {
      const { start, end } = monthRange(query.month, await this.timezoneOf(userId));
      where.spentAt = { gte: start, lt: end };
    }
    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      if (!cursor) throw Errors.invalidCursor();
      and.push({
        OR: [
          { spentAt: { lt: cursor.spentAt } },
          { spentAt: cursor.spentAt, id: { lt: cursor.id } },
        ],
      });
    }

    const rows = await this.db.transaction.findMany({
      where,
      orderBy: [{ spentAt: 'desc' }, { id: 'desc' }],
      take: TRANSACTIONS_PAGE_SIZE + 1,
    });
    const hasMore = rows.length > TRANSACTIONS_PAGE_SIZE;
    const items = hasMore ? rows.slice(0, TRANSACTIONS_PAGE_SIZE) : rows;
    const last = items.at(-1);
    return {
      items: items.map(toTransactionDto),
      nextCursor: hasMore && last ? encodeCursor({ spentAt: last.spentAt, id: last.id }) : null,
    };
  }

  async create(userId: string, body: CreateTransactionBody): Promise<Transaction> {
    await this.assertUsableCategory(userId, body.categoryId);
    const timezone = await this.timezoneOf(userId);
    this.assertNotFuture(body.date, timezone);
    const spentAt = this.spentAtFor(body.date, timezone, body.time);
    const row = await this.db.transaction.create({
      data: {
        userId,
        categoryId: body.categoryId,
        amountMinor: body.amountMinor,
        description: body.description ?? null,
        isEssential: body.isEssential ?? null,
        spentAt,
      },
    });
    return toTransactionDto(row);
  }

  async update(userId: string, id: string, body: UpdateTransactionBody): Promise<Transaction> {
    const existing = await this.db.transaction.findFirst({ where: { id, userId } });
    if (!existing) throw Errors.transactionNotFound();

    if (body.categoryId !== undefined && body.categoryId !== existing.categoryId) {
      await this.assertUsableCategory(userId, body.categoryId, existing.categoryId);
    }

    let spentAt: Date | undefined;
    if (body.date !== undefined || body.time !== undefined) {
      const timezone = await this.timezoneOf(userId);
      const currentDay = dayKeyOf(existing.spentAt, timezone);
      const day = body.date ?? currentDay;
      if (body.time !== undefined) {
        // A chosen time: that time on the (new or current) day.
        this.assertNotFuture(day, timezone);
        spentAt = this.spentAtFor(day, timezone, body.time);
      } else if (day !== currentDay) {
        // Another day without a time → now for today, 00:00 for an earlier day.
        this.assertNotFuture(day, timezone);
        spentAt = this.spentAtFor(day, timezone);
      }
      // Same day and no time → the original time is kept.
    }

    const row = await this.db.transaction.update({
      where: { id, userId },
      data: {
        amountMinor: body.amountMinor,
        categoryId: body.categoryId,
        description: body.description === undefined ? undefined : (body.description ?? null),
        isEssential: body.isEssential,
        spentAt,
      },
    });
    return toTransactionDto(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.db.transaction.deleteMany({ where: { id, userId } });
    if (count === 0) throw Errors.transactionNotFound();
  }

  /** Every day-level expense of the user as CSV (newest first), dates in the user's timezone. */
  async exportCsv(userId: string): Promise<string> {
    const timezone = await this.timezoneOf(userId);
    const rows = await this.db.transaction.findMany({
      where: { userId },
      orderBy: [{ spentAt: 'desc' }, { id: 'desc' }],
      include: { category: { select: { name: true, isEssential: true } } },
    });
    const lines = [
      csvRow(['Tarix', 'Saat', 'Kateqoriya', 'Əsas xərc', 'Məbləğ (AZN)', 'Açıqlama']),
    ];
    for (const t of rows) {
      const local = new TZDate(t.spentAt.getTime(), timezone);
      const time = `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`;
      lines.push(
        csvRow([
          dayKeyOf(t.spentAt, timezone),
          time,
          t.category.name,
          (t.isEssential ?? t.category.isEssential) ? 'Bəli' : 'Xeyr',
          minorToDecimalString(t.amountMinor),
          t.description ?? '',
        ]),
      );
    }
    return CSV_BOM + lines.join('\r\n') + '\r\n';
  }
}

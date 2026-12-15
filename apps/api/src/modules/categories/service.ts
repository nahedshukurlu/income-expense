import {
  MAX_CATEGORIES,
  type Category,
  type CreateCategoryBody,
  type DeleteCategoryResponse,
  type UpdateCategoryBody,
} from '@expense/shared';
import type { Db } from '../../db.ts';
import { Prisma, type Category as CategoryRow } from '../../generated/prisma/client.ts';
import { Errors } from '../../lib/errors.ts';

export function toCategoryDto(c: CategoryRow): Category {
  return {
    id: c.id,
    name: c.name,
    avatar: c.avatar,
    color: c.color.toUpperCase(),
    type: c.type,
    isEssential: c.isEssential,
    isArchived: c.isArchived,
    sortOrder: c.sortOrder,
    createdAt: c.createdAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export class CategoryService {
  constructor(private readonly db: Db) {}

  /** All categories, archived included (lists/stats still need them); expense first, active first. */
  async list(userId: string): Promise<Category[]> {
    const rows = await this.db.category.findMany({
      where: { userId },
      orderBy: [{ type: 'asc' }, { isArchived: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toCategoryDto);
  }

  async create(userId: string, body: CreateCategoryBody): Promise<Category> {
    const type = body.type ?? 'EXPENSE';
    const [count, last] = await Promise.all([
      this.db.category.count({ where: { userId } }),
      this.db.category.findFirst({
        where: { userId, type },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      }),
    ]);
    if (count >= MAX_CATEGORIES) throw Errors.categoryLimit(MAX_CATEGORIES);
    try {
      const row = await this.db.category.create({
        data: {
          userId,
          name: body.name,
          avatar: body.avatar,
          color: body.color.toUpperCase(),
          type,
          isEssential: type === 'EXPENSE' && (body.isEssential ?? false),
          sortOrder: (last?.sortOrder ?? -1) + 1,
        },
      });
      return toCategoryDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.categoryNameTaken();
      throw err;
    }
  }

  async update(userId: string, id: string, body: UpdateCategoryBody): Promise<Category> {
    if (body.isEssential) {
      const category = await this.db.category.findFirst({
        where: { id, userId },
        select: { type: true },
      });
      if (!category) throw Errors.categoryNotFound();
      if (category.type === 'INCOME') {
        throw Errors.validation({ isEssential: 'Yalnız xərc kateqoriyası əsas ola bilər' });
      }
    }
    try {
      const row = await this.db.category.update({
        where: { id, userId },
        data: {
          name: body.name,
          avatar: body.avatar,
          color: body.color?.toUpperCase(),
          isEssential: body.isEssential,
          isArchived: body.isArchived,
          sortOrder: body.sortOrder,
        },
      });
      return toCategoryDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.categoryNameTaken();
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025')
        throw Errors.categoryNotFound();
      throw err;
    }
  }

  /** Archives a category that still has transactions or monthly items; deletes it otherwise. */
  async remove(userId: string, id: string): Promise<DeleteCategoryResponse> {
    const category = await this.db.category.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!category) throw Errors.categoryNotFound();
    const [transactions, items] = await Promise.all([
      this.db.transaction.count({ where: { userId, categoryId: id }, take: 1 }),
      this.db.monthlyItem.count({ where: { userId, categoryId: id }, take: 1 }),
    ]);
    if (transactions + items > 0) {
      await this.db.category.update({ where: { id, userId }, data: { isArchived: true } });
      return { result: 'archived' };
    }
    try {
      await this.db.category.delete({ where: { id, userId } });
      return { result: 'deleted' };
    } catch (err) {
      // A transaction was added concurrently (FK violation) → archive instead.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        (err.code === 'P2003' || err.code === 'P2014')
      ) {
        await this.db.category.update({ where: { id, userId }, data: { isArchived: true } });
        return { result: 'archived' };
      }
      throw err;
    }
  }
}

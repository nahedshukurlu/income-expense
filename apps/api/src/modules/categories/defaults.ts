import { DEFAULT_CATEGORIES } from '@expense/shared';
import type { Prisma } from '../../generated/prisma/client.ts';

/** Default categories for a new user (used inside a nested `user.create`). */
export function defaultCategoryData(): Prisma.CategoryCreateManyUserInput[] {
  return DEFAULT_CATEGORIES.map((c, index) => ({
    name: c.name,
    avatar: c.avatar,
    color: c.color,
    type: c.type,
    isEssential: c.isEssential,
    // Expense and income categories are ordered separately.
    sortOrder: DEFAULT_CATEGORIES.slice(0, index).filter((d) => d.type === c.type).length,
  }));
}

/** Same, with an explicit userId (for `category.createMany`). */
export function defaultCategoryRows(userId: string): Prisma.CategoryCreateManyInput[] {
  return defaultCategoryData().map((c) => ({ ...c, userId }));
}

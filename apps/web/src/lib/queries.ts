'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type {
  Category,
  CategoryList,
  MonthStats,
  MonthlyItemList,
  MonthlyItemMonthList,
  MonthsResponse,
  TransactionPage,
  TrendResponse,
  User,
} from '@expense/shared';
import { api } from './api';

/** Filter by the effective "Əsas xərc" flag. */
export type EssentialFilter = 'all' | 'essential' | 'other';

/** Filter of the day-level expense list. */
export interface TransactionsFilter {
  month: string;
  categoryId: string | null;
  essential: EssentialFilter;
}

/** `?essential=` value for the API (none for 'all'). */
export function essentialParam(filter: EssentialFilter): string | null {
  return filter === 'all' ? null : String(filter === 'essential');
}

export const qk = {
  me: ['me'] as const,
  categories: ['categories'] as const,
  transactionsAll: ['transactions'] as const,
  transactions: (f: TransactionsFilter) => ['transactions', f] as const,
  statsAll: ['stats'] as const,
  /** Prefix of every cached variant (essential filters) of a month's stats. */
  monthStatsAll: (month: string) => ['stats', 'month', month] as const,
  monthStats: (month: string, essential: EssentialFilter = 'all') =>
    ['stats', 'month', month, essential] as const,
  months: ['stats', 'months'] as const,
  trend: (months: number) => ['stats', 'trend', months] as const,
  monthlyAll: ['monthly-items'] as const,
  /** Every item with its history (Aylıq screen). */
  monthlyItems: ['monthly-items', 'all'] as const,
  /** Items that apply to one month, with that month's amounts (home screen). */
  monthlyMonth: (month: string) => ['monthly-items', 'month', month] as const,
  adminAll: ['admin'] as const,
  adminUser: (id: string) => ['admin', 'user', id] as const,
  adminUsers: (f: { search: string; page: number }) => ['admin', 'users', f] as const,
};

/** The signed-in user; `null` right after the session ended in this tab (see useEndSession). */
export function useMe() {
  return useQuery<User | null>({
    queryKey: qk.me,
    queryFn: () => api<User>('/auth/me'),
    staleTime: 5 * 60_000,
  });
}

/** The signed-in user (only call below <AuthGuard>, where it is guaranteed to be loaded). */
export function useUser(): User {
  const { data } = useMe();
  if (!data) throw new Error('useUser() called outside of an authenticated screen');
  return data;
}

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: async () => (await api<CategoryList>('/categories')).items,
    staleTime: 60_000,
  });
}

/** Map of every category (archived too), for rendering transactions. */
export function useCategoryMap(): Map<string, Category> {
  const { data } = useCategories();
  return new Map((data ?? []).map((c) => [c.id, c]));
}

export function useTransactions(filter: TransactionsFilter) {
  return useInfiniteQuery({
    queryKey: qk.transactions(filter),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ month: filter.month });
      if (filter.categoryId) params.set('categoryId', filter.categoryId);
      const essential = essentialParam(filter.essential);
      if (essential) params.set('essential', essential);
      if (pageParam) params.set('cursor', pageParam);
      return api<TransactionPage>(`/transactions?${params.toString()}`, { signal });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useMonthStats(month: string, essential: EssentialFilter = 'all') {
  return useQuery({
    queryKey: qk.monthStats(month, essential),
    queryFn: () => {
      const param = essentialParam(essential);
      return api<MonthStats>(`/stats/month/${month}${param ? `?essential=${param}` : ''}`);
    },
  });
}

export function useMonths() {
  return useQuery({
    queryKey: qk.months,
    queryFn: async () => (await api<MonthsResponse>('/stats/months')).items,
  });
}

export function useTrend(months: number) {
  return useQuery({
    queryKey: qk.trend(months),
    queryFn: () => api<TrendResponse>(`/stats/trend?months=${months}`),
  });
}

export function useMonthlyItems() {
  return useQuery({
    queryKey: qk.monthlyItems,
    queryFn: async () => (await api<MonthlyItemList>('/monthly-items')).items,
  });
}

export function useMonthlyItemsForMonth(month: string) {
  return useQuery({
    queryKey: qk.monthlyMonth(month),
    queryFn: async () => (await api<MonthlyItemMonthList>(`/monthly-items?month=${month}`)).items,
  });
}

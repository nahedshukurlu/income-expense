'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  CreateMonthlyItemBody,
  MonthlyItem,
  SetMonthlyAmountBody,
  UpdateMonthlyItemBody,
} from '@expense/shared';
import { trackEvent } from './analytics';
import { api, errorMessage } from './api';
import { useT } from './i18n';
import { qk } from './queries';

/**
 * Monthly items (month-based income and fixed expenses) are few and their effect on
 * stats spans many months (versions, overrides, skips), so changes are not patched
 * optimistically: every mutation refetches the items and all stats.
 */
function useRefresh() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.monthlyAll }),
      qc.invalidateQueries({ queryKey: qk.statsAll }),
    ]);
}

const onError = (err: unknown) => toast.error(errorMessage(err));

export function useCreateMonthlyItem() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreateMonthlyItemBody) =>
      api<MonthlyItem>('/monthly-items', { method: 'POST', body }),
    onSuccess: () => {
      toast.success(t.transaction.monthlyCreated);
      trackEvent('monthly_item_created');
    },
    onError,
    onSettled: refresh,
  });
}

export function useUpdateMonthlyItem() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateMonthlyItemBody }) =>
      api<MonthlyItem>(`/monthly-items/${id}`, { method: 'PATCH', body }),
    onSuccess: () => toast.success(t.monthly.updated),
    onError,
    onSettled: refresh,
  });
}

export function useSetMonthlyAmount() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: SetMonthlyAmountBody }) =>
      api<MonthlyItem>(`/monthly-items/${id}/amount`, { method: 'POST', body }),
    onSuccess: () => toast.success(t.monthly.amountSaved),
    onError,
    onSettled: refresh,
  });
}

/** Skip (`skip: true`) or restore a single month. */
export function useSkipMonth() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, month, skip }: { id: string; month: string; skip: boolean }) =>
      api<MonthlyItem>(`/monthly-items/${id}/skip`, {
        method: skip ? 'POST' : 'DELETE',
        body: { month },
      }),
    onSuccess: (_item, { skip }) => toast.success(skip ? t.monthly.skipped : t.monthly.restored),
    onError,
    onSettled: refresh,
  });
}

/** Stops the item from `month` on; `monthLabel` is only used for the toast. */
export function useStopMonthlyItem() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, month }: { id: string; month: string; monthLabel: string }) =>
      api<MonthlyItem>(`/monthly-items/${id}/stop`, { method: 'POST', body: { month } }),
    onSuccess: (_item, { monthLabel }) => toast.success(t.monthly.stopped(monthLabel)),
    onError,
    onSettled: refresh,
  });
}

export function useDeleteMonthlyItem() {
  const t = useT();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/monthly-items/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success(t.monthly.deleted),
    onError,
    onSettled: refresh,
  });
}

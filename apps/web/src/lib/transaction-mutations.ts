'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  resolveSpentAt,
  type CreateTransactionBody,
  type Transaction,
  type UpdateTransactionBody,
} from '@expense/shared';
import { trackEvent } from './analytics';
import { api, errorMessage } from './api';
import { useT } from './i18n';
import { useCategoryMap, useUser } from './queries';
import {
  applyTransactionChange,
  applyUpdateBody,
  invalidateTransactionData,
  restoreSnapshot,
  snapshotTransactionCaches,
  type CacheSnapshot,
} from './transaction-cache';

export const OPTIMISTIC_PREFIX = 'optimistic-';
export const isOptimistic = (t: Transaction) => t.id.startsWith(OPTIMISTIC_PREFIX);

interface Ctx {
  snapshot: CacheSnapshot;
  optimistic: Transaction;
}

export function useCreateTransaction() {
  const t = useT();
  const qc = useQueryClient();
  const { timezone } = useUser();
  const categories = useCategoryMap();

  return useMutation<Transaction, Error, CreateTransactionBody, Ctx>({
    mutationFn: (body) => api<Transaction>('/transactions', { method: 'POST', body }),
    onMutate: async (body) => {
      const snapshot = await snapshotTransactionCaches(qc);
      const now = new Date().toISOString();
      const optimistic: Transaction = {
        id: `${OPTIMISTIC_PREFIX}${crypto.randomUUID()}`,
        categoryId: body.categoryId,
        amountMinor: body.amountMinor,
        description: body.description?.trim() || null,
        isEssential: body.isEssential ?? null,
        spentAt: resolveSpentAt(body.date, timezone, new Date(), body.time).toISOString(),
        createdAt: now,
        updatedAt: now,
      };
      applyTransactionChange(qc, timezone, categories, null, optimistic);
      return { snapshot, optimistic };
    },
    onSuccess: (saved, _body, ctx) => {
      applyTransactionChange(qc, timezone, categories, ctx.optimistic, saved);
      toast.success(t.transaction.created);
      trackEvent('transaction_created');
    },
    onError: (err, _body, ctx) => {
      if (ctx) restoreSnapshot(qc, ctx.snapshot);
      toast.error(t.transaction.saveFailed, { description: errorMessage(err) });
    },
    onSettled: () => invalidateTransactionData(qc),
  });
}

export function useUpdateTransaction() {
  const t = useT();
  const qc = useQueryClient();
  const { timezone } = useUser();
  const categories = useCategoryMap();

  return useMutation<Transaction, Error, { before: Transaction; body: UpdateTransactionBody }, Ctx>(
    {
      mutationFn: ({ before, body }) =>
        api<Transaction>(`/transactions/${before.id}`, { method: 'PATCH', body }),
      onMutate: async ({ before, body }) => {
        const snapshot = await snapshotTransactionCaches(qc);
        const optimistic = applyUpdateBody(before, body, timezone);
        applyTransactionChange(qc, timezone, categories, before, optimistic);
        return { snapshot, optimistic };
      },
      onSuccess: (saved, _vars, ctx) => {
        applyTransactionChange(qc, timezone, categories, ctx.optimistic, saved);
        toast.success(t.transaction.updated);
      },
      onError: (err, _vars, ctx) => {
        if (ctx) restoreSnapshot(qc, ctx.snapshot);
        toast.error(t.transaction.saveFailed, { description: errorMessage(err) });
      },
      onSettled: () => invalidateTransactionData(qc),
    },
  );
}

// ---- Delete with undo ---------------------------------------------------------------
//
// The row disappears immediately (optimistic). The DELETE request is only sent once the
// 5-second undo window has passed; "Geri qaytar" cancels it and rolls the caches back.
// If the page is closed during the window, pending deletes are flushed (keepalive fetch).

const UNDO_WINDOW_MS = 5000;
const pendingDeletes = new Map<string, (proceed: boolean) => void>();

class UndoneError extends Error {}

function waitForUndoWindow(id: string): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (proceed: boolean) => {
      clearTimeout(timer);
      pendingDeletes.delete(id);
      resolve(proceed);
    };
    const timer = setTimeout(() => finish(true), UNDO_WINDOW_MS);
    pendingDeletes.set(id, finish);
  });
}

export function undoDelete(id: string) {
  pendingDeletes.get(id)?.(false);
}

/** Sends every pending delete now (called on `pagehide`). */
export function flushPendingDeletes() {
  for (const finish of [...pendingDeletes.values()]) finish(true);
}

export function useDeleteTransaction() {
  const msg = useT();
  const qc = useQueryClient();
  const { timezone } = useUser();
  const categories = useCategoryMap();

  return useMutation<void, Error, Transaction, { snapshot: CacheSnapshot }>({
    mutationFn: async (t) => {
      const proceed = await waitForUndoWindow(t.id);
      if (!proceed) throw new UndoneError();
      await api<void>(`/transactions/${t.id}`, { method: 'DELETE', keepalive: true });
    },
    onMutate: async (t) => {
      const snapshot = await snapshotTransactionCaches(qc);
      applyTransactionChange(qc, timezone, categories, t, null);
      toast(msg.transaction.deleted, {
        id: `delete-${t.id}`,
        duration: UNDO_WINDOW_MS,
        action: { label: msg.common.undo, onClick: () => undoDelete(t.id) },
      });
      return { snapshot };
    },
    onError: (err, _t, ctx) => {
      if (ctx) restoreSnapshot(qc, ctx.snapshot);
      if (!(err instanceof UndoneError))
        toast.error(msg.transaction.deleteFailed, { description: errorMessage(err) });
    },
    onSettled: (_data, err) => {
      if (!(err instanceof UndoneError)) void invalidateTransactionData(qc);
    },
  });
}

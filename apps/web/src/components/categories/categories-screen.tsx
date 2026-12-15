'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArchiveRestore,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  MAX_CATEGORIES,
  type Category,
  type DeleteCategoryResponse,
  type TransactionType,
  type UpdateCategoryBody,
} from '@expense/shared';
import { CategoryAvatar } from '@/components/common/category-avatar';
import { EssentialBadge } from '@/components/common/essential-badge';
import { Segmented } from '@/components/common/segmented';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import {
  AlertDialog,
  AlertDialogAction,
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
import { Skeleton } from '@/components/ui/skeleton';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { qk, useCategories } from '@/lib/queries';
import { useCreateCategory } from '@/lib/category-mutations';
import { CategoryEditor } from './category-editor';

function useCategoryMutations() {
  const t = useT().categories;
  const qc = useQueryClient();
  // Names, avatars and colors also appear inside cached stats.
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.categories }),
      qc.invalidateQueries({ queryKey: qk.statsAll }),
    ]);
  const onError = (err: unknown) => toast.error(errorMessage(err));

  const create = useCreateCategory();

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCategoryBody }) =>
      api<Category>(`/categories/${id}`, { method: 'PATCH', body }),
    onError,
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      api<DeleteCategoryResponse>(`/categories/${id}`, { method: 'DELETE' }),
    onSuccess: (res) => toast.success(res.result === 'archived' ? t.archived : t.deleted),
    onError,
    onSettled: refresh,
  });

  /** Moves `id` one step up/down: optimistic reorder, then PATCH only the rows whose position changed. */
  const reorder = useMutation({
    mutationFn: async (changes: { id: string; sortOrder: number }[]) => {
      await Promise.all(
        changes.map((c) =>
          api(`/categories/${c.id}`, { method: 'PATCH', body: { sortOrder: c.sortOrder } }),
        ),
      );
    },
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: qk.categories });
      const previous = qc.getQueryData<Category[]>(qk.categories);
      const order = new Map(changes.map((c) => [c.id, c.sortOrder]));
      qc.setQueryData<Category[]>(qk.categories, (list) =>
        list
          ?.map((c) => (order.has(c.id) ? { ...c, sortOrder: order.get(c.id)! } : c))
          .sort(
            (a, b) =>
              a.type.localeCompare(b.type) ||
              Number(a.isArchived) - Number(b.isArchived) ||
              a.sortOrder - b.sortOrder,
          ),
      );
      return { previous };
    },
    onError: (err, _changes, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.categories, ctx.previous);
      onError(err);
    },
    onSettled: refresh,
  });

  return { create, update, remove, reorder };
}

export function CategoriesScreen() {
  const i18n = useT();
  const t = i18n.categories;
  usePageTitle(t.title);
  const categories = useCategories();
  const mutations = useCategoryMutations();
  const [tab, setTab] = useState<TransactionType>('EXPENSE');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [confirming, setConfirming] = useState<Category | null>(null);

  const all = categories.data ?? [];
  const ofTab = all.filter((c) => c.type === tab);
  const active = ofTab.filter((c) => !c.isArchived);
  const archived = ofTab.filter((c) => c.isArchived);
  const atLimit = all.length >= MAX_CATEGORIES;

  const move = (index: number, delta: -1 | 1) => {
    const next = [...active];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    const changes = next.flatMap((c, i) => (c.sortOrder === i ? [] : [{ id: c.id, sortOrder: i }]));
    if (changes.length) mutations.reorder.mutate(changes);
  };

  return (
    <>
      <Link
        href="/settings"
        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 pt-4 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {i18n.settings.backToSettings}
      </Link>
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <Button
            className="h-11"
            onClick={() => setEditing('new')}
            disabled={atLimit || categories.isPending}
          >
            <Plus className="size-4" aria-hidden />
            {t.add}
          </Button>
        }
      />

      <Segmented
        label={t.tabs}
        size="sm"
        className="mb-3"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'EXPENSE', label: t.tabExpense },
          { value: 'INCOME', label: t.tabIncome },
        ]}
      />

      {categories.isPending ? (
        <div className="space-y-2" aria-busy="true" aria-label={i18n.app.loading}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState emoji="🗃️" title={t.emptyTitle} text={t.emptyText} />
      ) : (
        <>
          <p className="mb-2 px-1 text-xs text-muted-foreground">
            {t.limitHint(all.length, MAX_CATEGORIES)}
          </p>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {active.map((c, i) => (
              <li key={c.id} className="flex min-h-16 items-center gap-1 py-1 pr-1 pl-3">
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  aria-label={t.editItem(c.name)}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
                >
                  <CategoryAvatar avatar={c.avatar} color={c.color} />
                  <span className="truncate font-medium">{c.name}</span>
                  {c.isEssential && <EssentialBadge />}
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t.moveUp(c.name)}
                  disabled={i === 0 || mutations.reorder.isPending}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUp className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t.moveDown(c.name)}
                  disabled={i === active.length - 1 || mutations.reorder.isPending}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t.editItem(c.name)}
                  onClick={() => setEditing(c)}
                >
                  <Pencil className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 text-destructive"
                  aria-label={t.archiveItem(c.name)}
                  onClick={() => setConfirming(c)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>

          {archived.length > 0 && (
            <section className="mt-8" aria-labelledby="archived-title">
              <h2 id="archived-title" className="px-1 text-sm font-semibold">
                {t.archivedSection}
              </h2>
              <p className="mb-2 px-1 text-xs text-muted-foreground">{t.archivedHint}</p>
              <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
                {archived.map((c) => (
                  <li key={c.id} className="flex min-h-16 items-center gap-3 py-1 pr-1 pl-3">
                    <CategoryAvatar avatar={c.avatar} color={c.color} className="opacity-60" />
                    <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                    <Button
                      variant="outline"
                      className="h-11"
                      aria-label={t.restoreItem(c.name)}
                      onClick={() =>
                        mutations.update.mutate(
                          { id: c.id, body: { isArchived: false } },
                          { onSuccess: () => toast.success(t.restored) },
                        )
                      }
                    >
                      <ArchiveRestore className="size-4" aria-hidden />
                      {t.restore}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <Drawer
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        repositionInputs={false}
      >
        <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-lg">
          <DrawerHeader className="text-left">
            <DrawerTitle>
              {editing === 'new' ? (tab === 'INCOME' ? t.newIncomeTitle : t.newTitle) : t.editTitle}
            </DrawerTitle>
            <DrawerDescription className="sr-only">{t.subtitle}</DrawerDescription>
          </DrawerHeader>
          {editing !== null && (
            <CategoryEditor
              key={editing === 'new' ? 'new' : editing.id}
              category={editing === 'new' ? null : editing}
              type={editing === 'new' ? tab : editing.type}
              saving={mutations.create.isPending || mutations.update.isPending}
              onSubmit={(body) => {
                if (editing === 'new') {
                  mutations.create.mutate(
                    { ...body, type: tab },
                    { onSuccess: () => setEditing(null) },
                  );
                } else {
                  mutations.update.mutate(
                    { id: editing.id, body },
                    {
                      onSuccess: () => {
                        toast.success(t.updated);
                        setEditing(null);
                      },
                    },
                  );
                }
              }}
            />
          )}
        </DrawerContent>
      </Drawer>

      <AlertDialog open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming ? t.confirmTitle(confirming.name) : ''}</AlertDialogTitle>
            <AlertDialogDescription>{t.confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">{i18n.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (confirming) mutations.remove.mutate(confirming.id);
                setConfirming(null);
              }}
            >
              {t.confirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

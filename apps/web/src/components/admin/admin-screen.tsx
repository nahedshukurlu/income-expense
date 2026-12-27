'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ADMIN_USERS_PAGE_SIZE, type AdminUser, type AdminUserList } from '@expense/shared';
import { useAdminFilter } from '@/components/admin/admin-filter';
import { AdminLogin } from '@/components/admin/admin-login';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageTitle } from '@/hooks/use-page-title';
import { api, errorMessage, isUnauthorized } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';

const SEARCH_DELAY_MS = 300;

const dateTime = (iso: string) => format(new Date(iso), 'dd.MM.yyyy HH:mm');

export function AdminScreen() {
  const t = useT().admin;
  usePageTitle(t.title);
  const { filter, setFilter } = useAdminFilter();

  const users = useQuery({
    queryKey: qk.adminUsers(filter),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(filter.page) });
      if (filter.search) params.set('search', filter.search);
      return api<AdminUserList>(`/admin/users?${params.toString()}`, { signal });
    },
    placeholderData: keepPreviousData,
  });

  // No session yet, or it has expired.
  if (users.isError && isUnauthorized(users.error)) return <AdminLogin />;
  if (users.isError) return <ErrorState error={users.error} onRetry={() => void users.refetch()} />;
  if (!users.data) return <LoadingRows />;
  return (
    <UserList
      data={users.data}
      page={filter.page}
      search={filter.search}
      onPage={(page) => setFilter({ ...filter, page })}
      onSearch={(search) => setFilter({ search, page: 1 })}
    />
  );
}

function UserList({
  data,
  page,
  search,
  onPage,
  onSearch,
}: {
  data: AdminUserList;
  page: number;
  search: string;
  onPage: (page: number) => void;
  onSearch: (search: string) => void;
}) {
  const t = useT().admin;
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (text === null) return;
    const timer = setTimeout(() => onSearch(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // Only typing starts a search, not a new callback from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const logout = useMutation({
    mutationFn: () => api('/admin/logout', { method: 'POST' }),
    onSuccess: () => qc.resetQueries({ queryKey: qk.adminAll }),
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={t.total(data.total)}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            <LogOut className="size-4" aria-hidden />
            {t.logout}
          </Button>
        }
      />
      <Input
        type="search"
        aria-label={t.search}
        placeholder={t.search}
        className="mb-4 h-11"
        value={text ?? search}
        onChange={(e) => setText(e.target.value)}
      />
      {data.items.length === 0 ? (
        <EmptyState emoji="🔍" title={t.empty} />
      ) : (
        <UserTable users={data.items} />
      )}
      {data.total > 0 && <Pagination page={page} total={data.total} onPage={onPage} />}
    </>
  );
}

/** First, last and the pages around the current one; `null` is a gap ("…"). */
function pageNumbers(page: number, pages: number): (number | null)[] {
  const shown = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === pages || Math.abs(n - page) <= 1,
  );
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1]! > 1 ? [null, n] : [n]));
}

function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const t = useT().admin;
  const pages = Math.ceil(total / ADMIN_USERS_PAGE_SIZE);
  const from = (page - 1) * ADMIN_USERS_PAGE_SIZE + 1;
  const to = Math.min(page * ADMIN_USERS_PAGE_SIZE, total);
  return (
    <nav
      className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row"
      aria-label={t.pages}
    >
      <p className="tabular text-sm text-muted-foreground">{t.range(from, to, total)}</p>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          className="size-11"
          aria-label={t.previous}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        {pageNumbers(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="px-1 text-muted-foreground" aria-hidden>
              …
            </span>
          ) : (
            <Button
              key={n}
              variant={n === page ? 'default' : 'ghost'}
              className="tabular size-11"
              aria-label={t.page(n)}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onPage(n)}
            >
              {n}
            </Button>
          ),
        )}
        <Button
          variant="outline"
          className="size-11"
          aria-label={t.next}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

function UserTable({ users }: { users: AdminUser[] }) {
  const t = useT().admin;
  const router = useRouter();
  return (
    <>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="border-b text-muted-foreground">
            <tr className="*:px-4 *:py-3 *:font-medium">
              <th scope="col">{t.user}</th>
              <th scope="col">{t.registered}</th>
              <th scope="col">{t.lastLogin}</th>
              <th scope="col" className="text-right">
                {t.transactions}
              </th>
              <th scope="col" className="text-right">
                {t.monthlyItems}
              </th>
              <th scope="col">{t.timezone}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => (
              // The whole row opens the user; the link inside is for keyboards and new tabs.
              <tr
                key={u.id}
                className="cursor-pointer transition-colors *:px-4 *:py-3 hover:bg-muted/50"
                onClick={() => router.push(`/admin/users/${u.id}`)}
              >
                <td>
                  <Link
                    href={`/admin/users/${u.id}`}
                    className="block"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="block font-medium">{u.name}</span>
                    <span className="block text-muted-foreground">{u.email}</span>
                  </Link>
                </td>
                <td className="tabular">{dateTime(u.createdAt)}</td>
                <td className="tabular">{u.lastLoginAt ? dateTime(u.lastLoginAt) : '—'}</td>
                <td className="tabular text-right">{u.transactionCount}</td>
                <td className="tabular text-right">{u.monthlyItemCount}</td>
                <td>{u.timezone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LoadingRows() {
  const t = useT();
  return (
    <div className="space-y-4 pt-6" aria-busy="true" aria-label={t.app.loading}>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

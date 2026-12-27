'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronDown, Loader2, LogOut } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  ADMIN_USERS_PAGE_SIZE,
  type AdminLoginBody,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserList,
} from '@expense/shared';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageTitle } from '@/hooks/use-page-title';
import { ApiError, api, errorMessage, isUnauthorized } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';
import { cn } from '@/lib/utils';

const SEARCH_DELAY_MS = 300;

const dateTime = (iso: string) => format(new Date(iso), 'dd.MM.yyyy HH:mm');

export function AdminScreen() {
  const t = useT().admin;
  usePageTitle(t.title);
  const [filter, setFilter] = useState({ search: '', page: 1 });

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
      onPage={(page) => setFilter((f) => ({ ...f, page }))}
      onSearch={(search) => setFilter({ search, page: 1 })}
    />
  );
}

function AdminLogin() {
  const t = useT().admin;
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');

  const login = useMutation({
    mutationFn: (body: AdminLoginBody) => api('/admin/login', { method: 'POST', body }),
    onSuccess: () => qc.resetQueries({ queryKey: qk.adminAll }),
  });
  const wrong = login.error instanceof ApiError && login.error.code === 'INVALID_CREDENTIALS';

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center">
      <h1 className="text-2xl font-bold tracking-tight">{t.loginTitle}</h1>
      <form
        className="mt-6 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate({ email, password });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="admin-email">{t.email}</Label>
          <Input
            id="admin-email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            className="h-11"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="admin-password">{t.password}</Label>
          <Input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            className="h-11"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {login.isError && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {wrong ? t.wrongCredentials : errorMessage(login.error)}
          </p>
        )}
        <Button
          type="submit"
          className="h-11 w-full text-base"
          disabled={!email || !password || login.isPending}
        >
          {login.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t.login}
        </Button>
      </form>
    </div>
  );
}

function UserList({
  data,
  page,
  onPage,
  onSearch,
}: {
  data: AdminUserList;
  page: number;
  onPage: (page: number) => void;
  onSearch: (search: string) => void;
}) {
  const t = useT().admin;
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(null);
  const pages = Math.max(1, Math.ceil(data.total / ADMIN_USERS_PAGE_SIZE));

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
        value={text ?? ''}
        onChange={(e) => setText(e.target.value)}
      />
      {data.items.length === 0 ? (
        <EmptyState emoji="🔍" title={t.empty} />
      ) : (
        <UserTable users={data.items} />
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3" aria-label={t.pages}>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            {t.previous}
          </Button>
          <span className="tabular text-sm text-muted-foreground">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            {t.next}
          </Button>
        </nav>
      )}
    </>
  );
}

function UserTable({ users }: { users: AdminUser[] }) {
  const t = useT().admin;
  const [openId, setOpenId] = useState<string | null>(null);
  return (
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
          {users.map((u) => {
            const open = openId === u.id;
            return (
              <Fragment key={u.id}>
                <tr className="*:px-4 *:py-3">
                  <td>
                    <button
                      type="button"
                      className="flex min-h-11 items-center gap-2 text-left"
                      aria-expanded={open}
                      aria-label={`${t.details}: ${u.name}`}
                      onClick={() => setOpenId(open ? null : u.id)}
                    >
                      <ChevronDown
                        className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
                        aria-hidden
                      />
                      <span>
                        <span className="block font-medium">{u.name}</span>
                        <span className="block text-muted-foreground">{u.email}</span>
                      </span>
                    </button>
                  </td>
                  <td className="tabular">{dateTime(u.createdAt)}</td>
                  <td className="tabular">{u.lastLoginAt ? dateTime(u.lastLoginAt) : '—'}</td>
                  <td className="tabular text-right">{u.transactionCount}</td>
                  <td className="tabular text-right">{u.monthlyItemCount}</td>
                  <td>{u.timezone}</td>
                </tr>
                {open && (
                  <tr>
                    <td colSpan={6} className="bg-muted/40 p-4">
                      <UserDetail id={u.id} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function UserDetail({ id }: { id: string }) {
  const t = useT().admin;
  const detail = useQuery({
    queryKey: qk.adminUser(id),
    queryFn: () => api<AdminUserDetail>(`/admin/users/${id}`),
  });
  if (detail.isError)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  if (!detail.data) return <Skeleton className="h-24 w-full" />;

  const d = detail.data;
  const facts = [
    [t.lastActivity, d.lastActivityAt ? dateTime(d.lastActivityAt) : '—'],
    [t.sessions, d.activeSessions],
    [t.categories, d.categoryCount],
    [t.currency, d.currency],
    [t.userId, id],
  ] as const;
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:gap-12">
      <dl className="grid grid-cols-[auto_auto] content-start justify-start gap-x-6 gap-y-2">
        {facts.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular font-medium">{value}</dd>
          </Fragment>
        ))}
      </dl>
      <div>
        <h2 className="font-medium">{t.monthsTitle}</h2>
        {d.months.length === 0 ? (
          <p className="mt-2 text-muted-foreground">{t.noRecords}</p>
        ) : (
          <table className="mt-2">
            <thead className="text-muted-foreground">
              <tr className="*:py-1 *:pr-6 *:font-normal">
                <th scope="col">{t.month}</th>
                <th scope="col">{t.transactions}</th>
                <th scope="col">{t.monthlyItems}</th>
              </tr>
            </thead>
            <tbody>
              {d.months.map((m) => (
                <tr key={m.month} className="tabular *:py-1 *:pr-6">
                  <td>{monthLabel(m.month)}</td>
                  <td>{m.transactions}</td>
                  <td>{m.monthlyItems}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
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

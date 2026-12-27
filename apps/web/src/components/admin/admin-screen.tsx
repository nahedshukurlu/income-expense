'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Loader2, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { usePageTitle } from '@/hooks/use-page-title';
import { ApiError, api, errorMessage, isUnauthorized } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';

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
  // The user stays set while the dialog closes, so its content doesn't vanish mid-animation.
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useBackToClose(open, close);
  const show = (user: AdminUser) => {
    setSelected(user);
    setOpen(true);
  };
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
              // The whole row is clickable; the button inside is for keyboards and screen readers.
              <tr
                key={u.id}
                className="cursor-pointer transition-colors *:px-4 *:py-3 hover:bg-muted/50"
                onClick={() => show(u)}
              >
                <td>
                  <button
                    type="button"
                    className="min-h-11 text-left"
                    aria-haspopup="dialog"
                    aria-label={`${t.details}: ${u.name}, ${u.email}`}
                  >
                    <span className="block font-medium">{u.name}</span>
                    <span className="block text-muted-foreground">{u.email}</span>
                  </button>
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
      {selected && <UserDialog user={selected} open={open} onClose={close} />}
    </>
  );
}

function UserDialog({
  user,
  open,
  onClose,
}: {
  user: AdminUser;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Rendered outside <main>, so it needs its own ph-no-capture (see app/admin/page.tsx). */}
      <DialogContent className="ph-no-capture" closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{user.name}</DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>
        <UserDetail user={user} />
      </DialogContent>
    </Dialog>
  );
}

function UserDetail({ user }: { user: AdminUser }) {
  const t = useT().admin;
  const detail = useQuery({
    queryKey: qk.adminUser(user.id),
    queryFn: () => api<AdminUserDetail>(`/admin/users/${user.id}`),
  });
  if (detail.isError)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  if (!detail.data) return <Skeleton className="h-72 w-full" />;

  const d = detail.data;
  const facts = [
    [t.registered, dateTime(user.createdAt)],
    [t.lastLogin, user.lastLoginAt ? dateTime(user.lastLoginAt) : '—'],
    [t.lastActivity, d.lastActivityAt ? dateTime(d.lastActivityAt) : '—'],
    [t.sessions, d.activeSessions],
    [t.transactions, user.transactionCount],
    [t.monthlyItems, user.monthlyItemCount],
    [t.categories, d.categoryCount],
    [t.currency, d.currency],
    [t.timezone, user.timezone],
    [t.userId, user.id],
  ] as const;
  return (
    <div className="space-y-5 text-sm">
      <dl className="divide-y rounded-xl border">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 px-3 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular min-w-0 text-right font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h3 className="font-medium">{t.monthsTitle}</h3>
        {d.months.length === 0 ? (
          <p className="mt-2 text-muted-foreground">{t.noRecords}</p>
        ) : (
          <table className="mt-2 w-full text-left">
            <thead className="border-b text-muted-foreground">
              <tr className="*:py-2 *:font-normal">
                <th scope="col">{t.month}</th>
                <th scope="col" className="text-right">
                  {t.transactions}
                </th>
                <th scope="col" className="text-right">
                  {t.monthlyItems}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {d.months.map((m) => (
                <tr key={m.month} className="tabular *:py-2">
                  <td>{monthLabel(m.month)}</td>
                  <td className="text-right">{m.transactions}</td>
                  <td className="text-right">{m.monthlyItems}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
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

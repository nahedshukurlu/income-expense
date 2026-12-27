'use client';

import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { AdminUserDetail } from '@expense/shared';
import { AdminLogin } from '@/components/admin/admin-login';
import { DeleteUser } from '@/components/admin/delete-user';
import { ErrorState, PageHeader } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageTitle } from '@/hooks/use-page-title';
import { api, isUnauthorized } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';

const dateTime = (iso: string) => format(new Date(iso), 'dd.MM.yyyy HH:mm');

export function AdminUserScreen({ id }: { id: string }) {
  const t = useT().admin;
  // Not the user's name: page titles reach analytics.
  usePageTitle(t.user);
  const detail = useQuery({
    queryKey: qk.adminUser(id),
    queryFn: () => api<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`),
  });
  if (detail.isError && isUnauthorized(detail.error)) return <AdminLogin />;
  return (
    <div className="mx-auto max-w-2xl pt-4">
      <Link
        href="/admin"
        className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t.backToUsers}
      </Link>
      {detail.isError ? (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      ) : detail.data ? (
        <UserDetail user={detail.data} />
      ) : (
        <Skeleton className="mt-6 h-96 w-full" />
      )}
    </div>
  );
}

function UserDetail({ user }: { user: AdminUserDetail }) {
  const t = useT().admin;
  const facts = [
    [t.registered, dateTime(user.createdAt)],
    [t.lastLogin, user.lastLoginAt ? dateTime(user.lastLoginAt) : '—'],
    [t.lastActivity, user.lastActivityAt ? dateTime(user.lastActivityAt) : '—'],
    [t.sessions, user.activeSessions],
    [t.transactions, user.transactionCount],
    [t.monthlyItems, user.monthlyItemCount],
    [t.categories, user.categoryCount],
    [t.currency, user.currency],
    [t.timezone, user.timezone],
    [t.userId, user.id],
  ] as const;
  return (
    <>
      <PageHeader title={user.name} subtitle={user.email} />
      <div className="space-y-5 text-sm">
        <dl className="divide-y rounded-2xl border bg-card">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular min-w-0 text-right font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <section>
          <h2 className="font-medium">{t.monthsTitle}</h2>
          {user.months.length === 0 ? (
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
                {user.months.map((m) => (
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
        <DeleteUser user={user} />
      </div>
    </>
  );
}

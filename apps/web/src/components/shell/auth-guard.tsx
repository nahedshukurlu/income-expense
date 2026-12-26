'use client';

import { WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ErrorState } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { identifyUser } from '@/lib/analytics';
import { isUnauthorized, onSessionEnded } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useMe } from '@/lib/queries';
import { useEndSession } from '@/lib/session';

/** Renders its children only for a signed-in user; otherwise redirects to /login. */
export function AuthGuard({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const endSession = useEndSession();
  const me = useMe();

  useEffect(() => {
    onSessionEnded(endSession);
    return () => onSessionEnded(null);
  }, [endSession]);

  // App opened with an existing session.
  const userId = me.data?.id;
  useEffect(() => {
    if (userId) identifyUser(userId);
  }, [userId]);

  // Signed out (error 401, or the session was ended in this tab): go to /login.
  const unauthorized = (me.isError && isUnauthorized(me.error)) || me.data === null;
  useEffect(() => {
    if (unauthorized) router.replace('/login');
  }, [unauthorized, router]);

  if (me.data) return children;

  if (me.isError && !unauthorized) {
    return (
      <div className="mx-auto max-w-md p-6 pt-24">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }

  if (me.fetchStatus === 'paused') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-6 pt-24 text-center">
        <WifiOff className="size-10 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">{t.offline.pageTitle}</h1>
        <p className="text-muted-foreground">{t.errors.network}</p>
      </div>
    );
  }

  return (
    <div
      className="mx-auto w-full max-w-2xl space-y-4 p-4 pt-6"
      aria-busy="true"
      aria-label={t.app.loading}
    >
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-32 w-full rounded-2xl" />
      <Skeleton className="h-11 w-full" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

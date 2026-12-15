'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { qk } from './queries';

/**
 * Ends the session in the client (logout, account deletion, refresh failure).
 *
 * The cache must not be cleared while signed-in screens are still mounted: they read
 * the user with useUser() and would re-render without one. So the user is first set to
 * `null` — AuthGuard re-renders and unmounts the screens — then we go to /login, where
 * the rest of the cache is dropped (see ClearCacheOnMount).
 */
export function useEndSession() {
  const qc = useQueryClient();
  const router = useRouter();
  return useCallback(() => {
    void qc.cancelQueries();
    qc.setQueryData(qk.me, null);
    router.replace('/login');
  }, [qc, router]);
}

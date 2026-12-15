'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SerwistProvider } from '@serwist/turbopack/react';
import { ThemeProvider } from 'next-themes';
import { useEffect, useState, type ReactNode } from 'react';
import { I18nProvider } from '@/components/i18n-provider';
import { Toaster } from '@/components/ui/sonner';
import { ApiError } from '@/lib/api';
import { flushPendingDeletes } from '@/lib/transaction-mutations';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Don't retry client errors (401/404/400…); retry transient failures twice.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
          failureCount < 2,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);

  useEffect(() => {
    // Deletes waiting for their undo window are sent before the page goes away.
    window.addEventListener('pagehide', flushPendingDeletes);
    return () => window.removeEventListener('pagehide', flushPendingDeletes);
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === 'development'}>
          <I18nProvider>{children}</I18nProvider>
          <Toaster position="top-center" richColors closeButton />
        </SerwistProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

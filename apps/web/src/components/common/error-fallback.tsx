'use client';

import { AlertTriangle, House, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';

/**
 * Shown by the error boundaries (error.tsx, global-error.tsx) instead of a crash.
 * Never shows the error itself; it only goes to the console for debugging.
 */
export function ErrorFallback({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center gap-3 px-6 py-16 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-destructive/10">
        <AlertTriangle className="size-7 text-destructive" aria-hidden />
      </span>
      <h1 className="text-lg font-semibold">{t.errors.crashTitle}</h1>
      <p className="text-sm text-muted-foreground">{t.errors.crashText}</p>
      <div className="mt-2 flex w-full flex-col gap-2">
        <Button className="h-11" onClick={() => retry()}>
          <RotateCw className="size-4" aria-hidden />
          {t.common.retry}
        </Button>
        <Button variant="outline" className="h-11" asChild>
          <Link href="/">
            <House className="size-4" aria-hidden />
            {t.errors.crashHome}
          </Link>
        </Button>
      </div>
    </div>
  );
}

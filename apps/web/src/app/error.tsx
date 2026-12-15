'use client';

import { ErrorFallback } from '@/components/common/error-fallback';

// Errors in the group layouts (auth guard, sheet provider) and the signed-out pages.
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main id="main" className="min-h-dvh">
      <ErrorFallback error={error} retry={retry} />
    </main>
  );
}

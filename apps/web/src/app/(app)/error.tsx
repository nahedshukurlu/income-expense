'use client';

import { ErrorFallback } from '@/components/common/error-fallback';

// Errors inside a screen: the bottom navigation stays usable.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorFallback error={error} retry={retry} />;
}

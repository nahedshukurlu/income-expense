'use client';

import { ErrorFallback } from '@/components/common/error-fallback';
import { useT } from '@/lib/i18n';
import './globals.css';

// Errors in the root layout itself. Replaces the whole document, so it has its own
// <html>/<body> and imports the global styles (it follows the system theme).
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  return (
    <html lang="az">
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <title>{t.app.name}</title>
        <main id="main">
          <ErrorFallback error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}

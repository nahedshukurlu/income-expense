'use client';

import { WifiOff } from 'lucide-react';
import { useT } from '@/lib/i18n';

// Small client pieces for server-rendered layouts, so their text follows the language.

export function SkipLink() {
  const t = useT();
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2"
    >
      {t.app.skipToContent}
    </a>
  );
}

export function AppName() {
  return <>{useT().app.name}</>;
}

export function OfflineContent({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <>
      <WifiOff className="size-12 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-bold">{t.offline.pageTitle}</h1>
      <p className="text-muted-foreground">{t.offline.pageText}</p>
      {children}
    </>
  );
}

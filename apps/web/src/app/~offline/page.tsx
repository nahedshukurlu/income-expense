import type { Metadata } from 'next';
import { OfflineContent } from '@/components/shell/localized';
import { ReloadButton } from './reload-button';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.offline.pageTitle };

export default function OfflinePage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <OfflineContent>
        <ReloadButton />
      </OfflineContent>
    </main>
  );
}

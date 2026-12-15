'use client';

import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';

export function ReloadButton() {
  const t = useT();
  return (
    <Button className="mt-2 h-11" onClick={() => window.location.reload()}>
      {t.offline.pageAction}
    </Button>
  );
}

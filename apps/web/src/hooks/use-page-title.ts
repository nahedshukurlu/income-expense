'use client';

import { useEffect } from 'react';
import { useT } from '@/lib/i18n';

/**
 * Sets the tab title in the current language ("Ayarlar · Xərclər"). Page metadata is
 * rendered on the server in the default language; this replaces it on the client.
 */
export function usePageTitle(title?: string) {
  const appName = useT().app.name;
  useEffect(() => {
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title, appName]);
}

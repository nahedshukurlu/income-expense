'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  DEFAULT_LOCALE,
  isLocale,
  LocaleContext,
  setRenderedLocale,
  type Locale,
} from '@/lib/i18n';

const STORAGE_NAME = 'lang';
const listeners = new Set<() => void>();

function readStored(): Locale {
  try {
    const value = localStorage.getItem(STORAGE_NAME);
    return isLocale(value) ? value : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE; // storage blocked (private mode etc.)
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the language.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_NAME) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Holds the UI language: Azerbaijani by default, the choice saved in localStorage on this
 * device. The server always renders the default language (it can't see localStorage);
 * a saved choice is applied right after hydration.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribe, readStored, () => DEFAULT_LOCALE);
  setRenderedLocale(locale);

  const setLocale = useCallback((next: Locale) => {
    try {
      localStorage.setItem(STORAGE_NAME, next);
    } catch {
      // Not saved; nothing else to do.
    }
    listeners.forEach((listener) => listener());
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
    <LocaleContext value={value}>
      {/* Remount on a language change, so every text — including ones computed by plain
          helpers or kept in component state — is rendered again in the new language. */}
      <Fragment key={locale}>{children}</Fragment>
    </LocaleContext>
  );
}

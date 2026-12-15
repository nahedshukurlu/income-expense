'use client';

import { LOCALE_NAMES, LOCALES, useLocale, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * Chooses the UI language. `full` (Settings) shows each language's name; `compact`
 * (login/registration) shows AZ / EN / RU.
 */
export function LanguageSwitcher({ variant = 'full' }: { variant?: 'full' | 'compact' }) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <div
      role="group"
      aria-label={t.settings.language}
      className={cn(
        'grid grid-cols-3 gap-1 rounded-xl bg-muted p-1',
        variant === 'compact' && 'inline-grid',
      )}
    >
      {LOCALES.map((value) => {
        const selected = locale === value;
        return (
          <button
            key={value}
            type="button"
            lang={value}
            aria-pressed={selected}
            aria-label={variant === 'compact' ? LOCALE_NAMES[value] : undefined}
            onClick={() => setLocale(value)}
            className={cn(
              'flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors',
              variant === 'compact' && 'min-w-11 uppercase',
              selected
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {variant === 'compact' ? value : LOCALE_NAMES[value]}
          </button>
        );
      })}
    </div>
  );
}

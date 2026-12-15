'use client';

import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Small "Əsas" pill marking an essential expense or category. */
export function EssentialBadge({ className }: { className?: string }) {
  const t = useT();
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full bg-amber-100 px-1.5 py-px text-[10px] leading-4 font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200',
        className,
      )}
    >
      {t.transaction.essentialBadge}
    </span>
  );
}

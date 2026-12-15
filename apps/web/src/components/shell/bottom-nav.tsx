'use client';

import { Archive, CalendarSync, House, Settings, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n';

const ITEMS = [
  { href: '/', navKey: 'home', icon: House },
  { href: '/archive', navKey: 'archive', icon: Archive },
  { href: '/monthly', navKey: 'monthly', icon: CalendarSync },
  { href: '/trends', navKey: 'trends', icon: TrendingUp },
  // Kateqoriyalar lives inside Ayarlar.
  { href: '/settings', navKey: 'settings', icon: Settings, also: ['/categories'] },
] as const;

export function BottomNav() {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav
      aria-label={t.nav.label}
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {ITEMS.map((item) => {
          const { href, navKey, icon: Icon } = item;
          const label = t.nav[navKey];
          const also: readonly string[] = 'also' in item ? item.also : [];
          const active =
            href === '/' ? pathname === '/' : [href, ...also].some((p) => pathname.startsWith(p));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-tight font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-5" aria-hidden strokeWidth={active ? 2.4 : 2} />
                <span className="text-center">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

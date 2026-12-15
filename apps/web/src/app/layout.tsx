import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import { Providers } from '@/components/providers';
import { SkipLink } from '@/components/shell/localized';
import { OfflineBanner } from '@/components/shell/offline-banner';
import { az } from '@/lib/i18n/az';
import './globals.css';

const geist = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin', 'latin-ext', 'cyrillic'], // latin-ext: ə, ğ, ş, ç, ı, İ; cyrillic: Русский
});

export const metadata: Metadata = {
  title: { default: az.app.name, template: `%s · ${az.app.name}` },
  description: az.app.description,
  applicationName: az.app.name,
  appleWebApp: { capable: true, title: az.app.name, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="az" className={geist.variable} suppressHydrationWarning>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <Providers>
          <SkipLink />
          <OfflineBanner />
          {children}
        </Providers>
      </body>
    </html>
  );
}

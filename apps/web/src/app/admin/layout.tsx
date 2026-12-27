import type { Metadata } from 'next';
import { AdminFilterProvider } from '@/components/admin/admin-filter';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  // ph-no-capture: other people's data must never end up in a PostHog session recording.
  return (
    <main id="main" className="ph-no-capture mx-auto w-full max-w-5xl px-4 pb-10">
      <AdminFilterProvider>{children}</AdminFilterProvider>
    </main>
  );
}

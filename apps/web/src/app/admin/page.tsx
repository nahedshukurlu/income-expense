import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = {
  title: az.admin.title,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  // ph-no-capture: other people's data must never end up in a PostHog session recording.
  return (
    <main id="main" className="ph-no-capture mx-auto w-full max-w-5xl px-4 pb-10">
      <AdminScreen />
    </main>
  );
}

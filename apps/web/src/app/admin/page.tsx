import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.admin.title };

export default function AdminPage() {
  return <AdminScreen />;
}

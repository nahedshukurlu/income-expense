import type { Metadata } from 'next';
import { AdminUserScreen } from '@/components/admin/admin-user-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.admin.user };

export default async function AdminUserPage({ params }: PageProps<'/admin/users/[id]'>) {
  const { id } = await params;
  return <AdminUserScreen id={id} />;
}

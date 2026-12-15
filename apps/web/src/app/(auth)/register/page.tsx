import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth/auth-form';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.auth.register };

export default function RegisterPage() {
  return <AuthForm mode="register" />;
}

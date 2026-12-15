import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth/auth-form';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.auth.login };

export default function LoginPage() {
  return <AuthForm mode="login" />;
}

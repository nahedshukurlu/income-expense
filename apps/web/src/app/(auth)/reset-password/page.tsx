import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/password-reset-forms';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.auth.resetTitle, robots: { index: false } };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}

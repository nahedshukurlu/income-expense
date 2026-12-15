import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/settings/settings-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.settings.title };

export default function SettingsPage() {
  return <SettingsScreen />;
}

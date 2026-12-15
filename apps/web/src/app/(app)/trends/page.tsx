import type { Metadata } from 'next';
import { TrendsScreen } from '@/components/trends/trends-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.trends.title };

export default function TrendsPage() {
  return <TrendsScreen />;
}

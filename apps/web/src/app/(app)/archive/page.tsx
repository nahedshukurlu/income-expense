import type { Metadata } from 'next';
import { ArchiveScreen } from '@/components/archive/archive-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.archive.title };

export default function ArchivePage() {
  return <ArchiveScreen />;
}

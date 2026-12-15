import type { Metadata } from 'next';
import { CategoriesScreen } from '@/components/categories/categories-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.categories.title };

export default function CategoriesPage() {
  return <CategoriesScreen />;
}

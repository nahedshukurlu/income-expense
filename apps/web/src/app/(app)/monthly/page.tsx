import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MonthlyScreen } from '@/components/monthly/monthly-screen';
import { az } from '@/lib/i18n/az';

export const metadata: Metadata = { title: az.monthly.title };

export default function MonthlyPage() {
  // useSearchParams (?id= opens an item) needs a Suspense boundary.
  return (
    <Suspense>
      <MonthlyScreen />
    </Suspense>
  );
}

import { TransactionSheetProvider } from '@/components/transaction/transaction-sheet';
import { AuthGuard } from '@/components/shell/auth-guard';
import { BottomNav } from '@/components/shell/bottom-nav';

export default function AppLayout({ children }: LayoutProps<'/'>) {
  return (
    <AuthGuard>
      <TransactionSheetProvider>
        <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
          <main id="main" className="flex-1 px-4 pb-32">
            {children}
          </main>
        </div>
        <BottomNav />
      </TransactionSheetProvider>
    </AuthGuard>
  );
}

import { ClearCacheOnMount } from '@/components/auth/clear-cache-on-mount';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { AppName } from '@/components/shell/localized';

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10"
    >
      <div className="mb-8 flex items-center gap-3">
        <span
          className="flex size-12 items-center justify-center rounded-2xl bg-primary text-2xl text-primary-foreground"
          aria-hidden
        >
          ₼
        </span>
        <span className="flex-1 text-xl font-bold tracking-tight">
          <AppName />
        </span>
        <LanguageSwitcher variant="compact" />
      </div>
      <ClearCacheOnMount />
      {children}
    </main>
  );
}

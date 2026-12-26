'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Shapes,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { DeleteMeBody, UpdateMeBody, User } from '@expense/shared';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { PageHeader } from '@/components/common/states';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { resetAnalytics, trackEvent } from '@/lib/analytics';
import { api, apiFetch, errorMessage } from '@/lib/api';
import { getT, useT } from '@/lib/i18n';
import { qk, useUser } from '@/lib/queries';
import { useEndSession } from '@/lib/session';
import { cn } from '@/lib/utils';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `section-${title}`;
  return (
    <section aria-labelledby={id} className="rounded-2xl border bg-card p-4">
      <h2 id={id} className="mb-3 text-sm font-semibold text-muted-foreground">
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function SettingsScreen() {
  const t = useT().settings;
  const user = useUser();
  usePageTitle(t.title);
  const qc = useQueryClient();
  const endSession = useEndSession();

  const updateMe = useMutation({
    mutationFn: (body: UpdateMeBody) => api<User>('/auth/me', { method: 'PATCH', body }),
    onSuccess: (saved, body) => {
      qc.setQueryData(qk.me, saved);
      if (body.timezone) {
        // Months and days are regrouped in the new timezone.
        void qc.invalidateQueries({ queryKey: qk.transactionsAll });
        void qc.invalidateQueries({ queryKey: qk.statsAll });
        toast.success(t.timezoneSaved);
      } else {
        toast.success(t.nameSaved);
      }
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    // Even if the request fails (e.g. offline), the user is signed out on this device.
    onSettled: () => {
      endSession();
      resetAnalytics();
    },
  });

  return (
    <>
      <PageHeader title={t.title} />
      <div className="space-y-4">
        <Section title={t.profile}>
          <NameForm
            initial={user.name}
            saving={updateMe.isPending}
            onSave={(name) => updateMe.mutate({ name })}
          />
          <div>
            <p className="text-sm font-medium">{t.email}</p>
            <p className="text-sm text-muted-foreground">{user.email}</p>
          </div>
          <div>
            <p className="text-sm font-medium">{t.currency}</p>
            <p className="text-sm text-muted-foreground">{t.currencyValue}</p>
          </div>
        </Section>

        <Section title={t.timezone}>
          <TimezoneSelect
            value={user.timezone}
            onChange={(timezone) => updateMe.mutate({ timezone })}
          />
        </Section>

        <Section title={t.language}>
          <LanguageSwitcher />
          <p className="text-xs text-muted-foreground">{t.languageHint}</p>
        </Section>

        <Section title={t.appearance}>
          <ThemeChooser />
        </Section>

        <Section title={t.categories}>
          <Link
            href="/categories"
            className="-m-2 flex min-h-12 items-center gap-3 rounded-lg p-2 hover:bg-muted"
          >
            <Shapes className="size-5 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{t.categories}</span>
              <span className="block text-xs text-muted-foreground">{t.categoriesHint}</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </Link>
        </Section>

        <Section title={t.data}>
          <p className="text-sm text-muted-foreground">{t.exportHint}</p>
          <ExportButton path="/transactions/export.csv" label={t.exportTransactions} />
          <ExportButton path="/monthly-items/export.csv" label={t.exportMonthly} />
        </Section>

        <Section title={t.account}>
          <Button
            variant="outline"
            className="h-11 w-full text-destructive"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {logout.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <LogOut className="size-4" aria-hidden />
            )}
            {logout.isPending ? t.loggingOut : t.logout}
          </Button>
        </Section>

        <DangerZone />
      </div>
    </>
  );
}

function DangerZone() {
  const t = useT().settings;
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="danger-zone-title"
      className="rounded-2xl border border-destructive/40 bg-card p-4"
    >
      <h2
        id="danger-zone-title"
        className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-destructive"
      >
        <TriangleAlert className="size-4" aria-hidden />
        {t.dangerZone}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">{t.deleteAccountHint}</p>
      <Button
        variant="destructive"
        className="h-11 w-full bg-destructive text-white hover:bg-destructive/90"
        onClick={() => setOpen(true)}
      >
        {t.deleteAccount}
      </Button>
      <DeleteAccountDialog open={open} onOpenChange={setOpen} />
    </section>
  );
}

function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const i18n = useT();
  const t = i18n.settings;
  const endSession = useEndSession();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const remove = useMutation({
    mutationFn: (body: DeleteMeBody) => api<void>('/auth/me', { method: 'DELETE', body }),
    onSuccess: () => {
      endSession();
      trackEvent('account_deleted');
      resetAnalytics();
      toast.success(t.deleted);
    },
    onError: (err) => {
      setError(errorMessage(err));
    },
  });

  const close = (next: boolean) => {
    if (remove.isPending) return;
    onOpenChange(next);
    if (!next) {
      setPassword('');
      setError(null);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (!password || remove.isPending) return;
            setError(null);
            remove.mutate({ password });
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.deleteText}</AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {t.deleteExportHint}{' '}
              <button
                type="button"
                className="inline-flex min-h-6 items-center gap-1 font-medium text-primary underline underline-offset-2 disabled:opacity-60"
                disabled={exporting}
                onClick={() => {
                  setExporting(true);
                  void downloadAllCsv().finally(() => setExporting(false));
                }}
              >
                {exporting && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
                {t.deleteExport}
              </button>
            </p>
            <div className="space-y-2">
              <Label htmlFor="delete-password">{t.deletePassword}</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? 'delete-password-error' : undefined}
                className="h-11"
              />
              {error && (
                <p id="delete-password-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={remove.isPending}>
              {i18n.common.cancel}
            </AlertDialogCancel>
            <Button
              type="submit"
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={!password || remove.isPending}
            >
              {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {remove.isPending ? t.deleting : t.deleteConfirm}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function NameForm({
  initial,
  saving,
  onSave,
}: {
  initial: string;
  saving: boolean;
  onSave: (name: string) => void;
}) {
  const i18n = useT();
  const t = i18n.settings;
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  const valid = trimmed.length > 0 && trimmed.length <= 80;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && trimmed !== initial) onSave(trimmed);
      }}
    >
      <Label htmlFor="settings-name">{t.name}</Label>
      <div className="flex gap-2">
        <Input
          id="settings-name"
          value={name}
          maxLength={80}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!valid}
          className="h-11"
        />
        <Button type="submit" className="h-11" disabled={!valid || trimmed === initial || saving}>
          {i18n.common.save}
        </Button>
      </div>
      {!valid && <p className="text-sm text-destructive">{i18n.auth.validation.nameRequired}</p>}
    </form>
  );
}

function TimezoneSelect({ value, onChange }: { value: string; onChange: (tz: string) => void }) {
  const t = useT().settings;
  const zones = useMemo(() => {
    const list =
      typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
    return list.includes(value) ? list : [value, ...list];
  }, [value]);
  return (
    <div className="space-y-2">
      <Label htmlFor="settings-timezone">{t.timezone}</Label>
      <select
        id="settings-timezone"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="settings-timezone-hint"
        className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        {zones.map((z) => (
          <option key={z} value={z}>
            {z.replace(/_/g, ' ')}
          </option>
        ))}
      </select>
      <p id="settings-timezone-hint" className="text-xs text-muted-foreground">
        {t.timezoneHint}
      </p>
    </div>
  );
}

const subscribeNoop = () => () => {};

function ThemeChooser() {
  const t = useT().settings;
  const { theme, setTheme } = useTheme();
  // next-themes only knows the theme on the client.
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const options = [
    { value: 'system', label: t.themeSystem, icon: Monitor },
    { value: 'light', label: t.themeLight, icon: Sun },
    { value: 'dark', label: t.themeDark, icon: Moon },
  ] as const;
  return (
    <div
      role="group"
      aria-label={t.darkMode}
      className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
    >
      {options.map(({ value, label, icon: Icon }) => {
        const selected = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={selected}
            onClick={() => setTheme(value)}
            className={cn(
              'flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors',
              selected
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Downloads a CSV export (`path` under /api/v1); reports the result with a toast. */
async function downloadCsv(path: string) {
  const t = getT().settings;
  try {
    // Through apiFetch so an expired access token is refreshed first.
    const res = await apiFetch(path);
    const blob = await res.blob();
    const name =
      /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'xercler.csv';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(t.exportDone);
  } catch (err) {
    toast.error(errorMessage(err));
  }
}

/** Both exports: day-level expenses and monthly items. */
async function downloadAllCsv() {
  await downloadCsv('/transactions/export.csv');
  await downloadCsv('/monthly-items/export.csv');
}

function ExportButton({ path, label }: { path: string; label: string }) {
  const t = useT().settings;
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    await downloadCsv(path);
    setBusy(false);
  };

  return (
    <Button
      variant="outline"
      className="h-11 w-full justify-start"
      onClick={() => void download()}
      disabled={busy}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Download className="size-4" aria-hidden />
      )}
      <span className="truncate">{busy ? t.exporting : label}</span>
    </Button>
  );
}

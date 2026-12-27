'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { AdminLoginBody } from '@expense/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { qk } from '@/lib/queries';

/** Shown in place of any admin page while there is no session. */
export function AdminLogin() {
  const t = useT().admin;
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');

  const login = useMutation({
    mutationFn: (body: AdminLoginBody) => api('/admin/login', { method: 'POST', body }),
    onSuccess: () => qc.resetQueries({ queryKey: qk.adminAll }),
  });
  const wrong = login.error instanceof ApiError && login.error.code === 'INVALID_CREDENTIALS';

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center">
      <h1 className="text-2xl font-bold tracking-tight">{t.loginTitle}</h1>
      <form
        className="mt-6 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate({ email, password });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="admin-email">{t.email}</Label>
          <Input
            id="admin-email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            className="h-11"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="admin-password">{t.password}</Label>
          <Input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            className="h-11"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {login.isError && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {wrong ? t.wrongCredentials : errorMessage(login.error)}
          </p>
        )}
        <Button
          type="submit"
          className="h-11 w-full text-base"
          disabled={!email || !password || login.isPending}
        >
          {login.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t.login}
        </Button>
      </form>
    </div>
  );
}

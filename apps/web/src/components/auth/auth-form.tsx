'use client';

import { usePageTitle } from '@/hooks/use-page-title';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, type AuthResponse } from '@expense/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { identifyUser, trackEvent } from '@/lib/analytics';
import { api, errorMessage } from '@/lib/api';
import { getT, useT } from '@/lib/i18n';
import { qk, useMe } from '@/lib/queries';

/** Validation messages are looked up when shown, in the current language. */
const vt = () => getT().auth.validation;

const loginSchema = z.object({
  name: z.string().optional(),
  email: z
    .string()
    .trim()
    .email({ error: () => vt().emailInvalid }),
  password: z
    .string()
    .min(1, { error: () => vt().passwordRequired })
    .max(PASSWORD_MAX_LENGTH, { error: () => vt().passwordTooLong }),
});

const registerSchema = loginSchema.extend({
  name: z
    .string()
    .trim()
    .min(1, { error: () => vt().nameRequired })
    .max(80, { error: () => vt().nameTooLong }),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, { error: () => vt().passwordTooShort })
    .max(PASSWORD_MAX_LENGTH, { error: () => vt().passwordTooLong }),
});

type FormValues = z.infer<typeof loginSchema>;

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const t = useT();
  const isRegister = mode === 'register';
  usePageTitle(isRegister ? t.auth.register : t.auth.login);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Already signed in? Go straight to the app.
  const me = useMe();
  useEffect(() => {
    if (me.data) router.replace('/');
  }, [me.data, router]);

  const form = useForm<FormValues>({
    resolver: zodResolver(isRegister ? registerSchema : loginSchema),
    defaultValues: { name: '', email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const { user } = await api<AuthResponse>(isRegister ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: isRegister ? values : { email: values.email, password: values.password },
      });
      identifyUser(user.id);
      trackEvent(isRegister ? 'signed_up' : 'logged_in');
      queryClient.clear();
      queryClient.setQueryData(qk.me, user);
      router.replace('/');
    } catch (err) {
      setServerError(errorMessage(err));
    }
  });

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">
        {isRegister ? t.auth.registerTitle : t.auth.loginTitle}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {isRegister ? t.auth.registerSubtitle : t.auth.loginSubtitle}
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
        {isRegister && (
          <Field id="name" label={t.auth.name} error={errors.name?.message}>
            <Input
              id="name"
              autoComplete="name"
              placeholder={t.auth.namePlaceholder}
              className="h-11"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'name-error' : undefined}
              {...form.register('name')}
            />
          </Field>
        )}

        <Field id="email" label={t.auth.email} error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            placeholder={t.auth.emailPlaceholder}
            className="h-11"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
        </Field>

        <Field
          id="password"
          label={t.auth.password}
          error={errors.password?.message}
          hint={isRegister ? t.auth.passwordHint : undefined}
        >
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              className="h-11 pr-12"
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password ? 'password-error' : isRegister ? 'password-hint' : undefined
              }
              {...form.register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden />
              ) : (
                <Eye className="size-4" aria-hidden />
              )}
            </button>
          </div>
        </Field>

        {serverError && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {serverError}
          </p>
        )}

        <Button type="submit" className="h-11 w-full text-base" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isSubmitting
            ? isRegister
              ? t.auth.registering
              : t.auth.loggingIn
            : isRegister
              ? t.auth.register
              : t.auth.login}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {isRegister ? t.auth.haveAccount : t.auth.noAccount}{' '}
        <Link
          href={isRegister ? '/login' : '/register'}
          className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
        >
          {isRegister ? t.auth.toLogin : t.auth.toRegister}
        </Link>
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

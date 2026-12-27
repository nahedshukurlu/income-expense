'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@expense/shared';
import { Field, FormError, PasswordInput } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePageTitle } from '@/hooks/use-page-title';
import { api, errorMessage } from '@/lib/api';
import { getLocale, getT, useT } from '@/lib/i18n';
import { getResetToken, subscribeResetToken } from '@/lib/reset-token';

const vt = () => getT().auth.validation;

const forgotSchema = z.object({
  email: z
    .string()
    .trim()
    .email({ error: () => vt().emailInvalid }),
});

const resetSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, { error: () => vt().passwordTooShort })
      .max(PASSWORD_MAX_LENGTH, { error: () => vt().passwordTooLong }),
    repeat: z.string(),
  })
  .refine((v) => v.password === v.repeat, {
    path: ['repeat'],
    error: () => vt().passwordMismatch,
  });

/** Asks for the email and sends the reset link. */
export function ForgotPasswordForm() {
  const t = useT().auth;
  usePageTitle(t.forgotTitle);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setServerError(null);
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email, locale: getLocale() } });
      setSentTo(email);
    } catch (err) {
      setServerError(errorMessage(err));
    }
  });

  if (sentTo) {
    return <Message title={t.forgotSentTitle} text={t.forgotSent(sentTo)} link={t.backToLogin} />;
  }
  return (
    <div>
      <Heading title={t.forgotTitle} text={t.forgotSubtitle} />
      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
        <Field id="email" label={t.email} error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            placeholder={t.emailPlaceholder}
            className="h-11"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
        </Field>
        <FormError message={serverError} />
        <SubmitButton pending={isSubmitting}>{t.forgotSubmit}</SubmitButton>
      </form>
      <AuthLink href="/login">{t.backToLogin}</AuthLink>
    </div>
  );
}

/** Opened from the email: sets the new password. */
export function ResetPasswordForm() {
  const t = useT().auth;
  usePageTitle(t.resetTitle);
  // `undefined` while rendering on the server, `null` when the page was opened without a link.
  const token = useSyncExternalStore(subscribeResetToken, getResetToken, () => undefined);
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', repeat: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setServerError(null);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      setServerError(errorMessage(err));
    }
  });

  if (done) return <Message title={t.resetDoneTitle} text={t.resetDone} link={t.login} />;
  if (token === null) {
    return (
      <Message
        title={t.resetTitle}
        text={t.resetNoLink}
        link={t.forgotSubmit}
        href="/forgot-password"
      />
    );
  }
  return (
    <div>
      <Heading title={t.resetTitle} text={t.resetSubtitle} />
      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
        <Field
          id="password"
          label={t.newPassword}
          error={errors.password?.message}
          hint={t.passwordHint}
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : 'password-hint'}
            {...form.register('password')}
          />
        </Field>
        <Field id="repeat" label={t.repeatPassword} error={errors.repeat?.message}>
          <PasswordInput
            id="repeat"
            autoComplete="new-password"
            aria-invalid={!!errors.repeat}
            aria-describedby={errors.repeat ? 'repeat-error' : undefined}
            {...form.register('repeat')}
          />
        </Field>
        <FormError message={serverError} />
        <SubmitButton pending={isSubmitting}>{t.resetSubmit}</SubmitButton>
      </form>
      <AuthLink href="/forgot-password">{t.requestNewLink}</AuthLink>
    </div>
  );
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm break-words text-muted-foreground">{text}</p>
    </>
  );
}

function Message({
  title,
  text,
  link,
  href = '/login',
}: {
  title: string;
  text: string;
  link: string;
  href?: string;
}) {
  return (
    <div role="status">
      <Heading title={title} text={text} />
      <Button asChild className="mt-8 h-11 w-full text-base">
        <Link href={href}>{link}</Link>
      </Button>
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" className="h-11 w-full text-base" disabled={pending}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <p className="mt-6 text-center text-sm">
      <Link
        href={href}
        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
      >
        {children}
      </Link>
    </p>
  );
}

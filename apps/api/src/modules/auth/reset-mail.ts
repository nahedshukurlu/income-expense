import type { ForgotPasswordBody } from '@expense/shared';
import type { Mail } from '../../lib/mailer.ts';

const TEXTS: Record<
  ForgotPasswordBody['locale'],
  { subject: string; intro: string; button: string; note: string }
> = {
  az: {
    subject: 'Şifrənin yenilənməsi',
    intro: 'Xərclər hesabınız üçün yeni şifrə təyin etmək istəyi aldıq.',
    button: 'Yeni şifrə təyin et',
    note: 'Link 1 saat etibarlıdır və yalnız bir dəfə işləyir. Bu istəyi siz göndərməmisinizsə, məktubu nəzərə almayın: şifrəniz dəyişməyəcək.',
  },
  en: {
    subject: 'Reset your password',
    intro: 'We received a request to set a new password for your Xərclər account.',
    button: 'Set a new password',
    note: "The link is valid for 1 hour and works only once. If you didn't request this, ignore this email: your password won't change.",
  },
  ru: {
    subject: 'Сброс пароля',
    intro: 'Мы получили запрос на новый пароль для вашего аккаунта Xərclər.',
    button: 'Задать новый пароль',
    note: 'Ссылка действует 1 час и срабатывает только один раз. Если вы не отправляли запрос, проигнорируйте письмо: пароль не изменится.',
  },
};

/** `link` is built by us from safe characters only; no user-written text goes into the email. */
export function resetMail(to: string, link: string, locale: ForgotPasswordBody['locale']): Mail {
  const t = TEXTS[locale];
  return {
    to,
    subject: t.subject,
    text: `${t.intro}\n\n${t.button}: ${link}\n\n${t.note}\n`,
    html: `<!doctype html><html lang="${locale}"><body style="font-family:sans-serif;color:#18181b;line-height:1.5">
<p>${t.intro}</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#18181b;color:#ffffff;text-decoration:none">${t.button}</a></p>
<p style="font-size:13px;word-break:break-all">${link}</p>
<p style="font-size:13px;color:#52525b">${t.note}</p>
</body></html>`,
  };
}

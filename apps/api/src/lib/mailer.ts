/** Sends transactional email. */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendMail = (mail: Mail) => Promise<void>;

/** Brevo over HTTPS (hosts such as Render's free plan block the SMTP ports). */
export function brevoMailer(apiKey: string, from: string): SendMail {
  return async ({ to, subject, text, html }) => {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { email: from, name: 'Xərclər' },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`Brevo answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
  };
}

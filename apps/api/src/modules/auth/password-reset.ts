import type { FastifyBaseLogger } from 'fastify';
import type { ForgotPasswordBody, ResetPasswordBody } from '@expense/shared';
import type { Db } from '../../db.ts';
import { RESET_MAIL_COOLDOWN_MS } from '../../lib/auth-config.ts';
import { Errors } from '../../lib/errors.ts';
import type { SendMail } from '../../lib/mailer.ts';
import { hashPassword } from '../../lib/password.ts';
import { createResetToken, resetTokenUserId, verifyResetToken } from '../../lib/reset-token.ts';
import { resetMail } from './reset-mail.ts';

export class PasswordResetService {
  /** User id → time of the last email. In memory: a restart only allows one email more. */
  private readonly lastSent = new Map<string, number>();

  constructor(
    private readonly db: Db,
    private readonly secret: string,
    private readonly now: () => Date,
    /** null = email isn't configured. */
    private readonly sendMail: SendMail | null,
    private readonly webOrigin: string,
    private readonly log: FastifyBaseLogger,
  ) {}

  /**
   * Emails a reset link if the account exists. The caller can't tell whether it does: the
   * answer is the same and doesn't wait for the email (failures are only logged).
   */
  async request({ email, locale }: ForgotPasswordBody): Promise<void> {
    if (!this.sendMail) throw Errors.emailUnavailable();
    const user = await this.db.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!user) return;

    const now = this.now();
    const last = this.lastSent.get(user.id);
    if (last !== undefined && now.getTime() - last < RESET_MAIL_COOLDOWN_MS) return;
    this.lastSent.set(user.id, now.getTime());

    // In the fragment, so the token is never sent to (or logged by) the web server.
    const link = `${this.webOrigin}/reset-password#token=${createResetToken(user, this.secret, now)}`;
    this.sendMail(resetMail(user.email, link, locale)).catch((err: unknown) => {
      this.lastSent.delete(user.id);
      this.log.error({ err }, 'password reset email failed');
    });
  }

  /** Sets the new password and signs the user out everywhere. */
  async reset({ token, password }: ResetPasswordBody): Promise<void> {
    const now = this.now();
    const user = await this.db.user.findUnique({
      where: { id: resetTokenUserId(token) },
      select: { id: true, passwordHash: true },
    });
    if (!user || !verifyResetToken(token, user, this.secret, now)) throw Errors.resetLinkInvalid();

    const passwordHash = await hashPassword(password);
    await this.db.$transaction(async (tx) => {
      // Compare-and-set, so the same link can't be used twice in parallel.
      const { count } = await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash },
      });
      if (count === 0) throw Errors.resetLinkInvalid();
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}

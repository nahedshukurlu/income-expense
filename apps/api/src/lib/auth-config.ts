/** Auth timing rules (see README → Auth). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
/** Sliding lifetime: each refresh extends the session by this much… */
export const REFRESH_SLIDING_MS = 30 * 24 * 60 * 60 * 1000;
/** …but never beyond this from the first login of the token family. */
export const SESSION_MAX_MS = 90 * 24 * 60 * 60 * 1000;
/** A just-rotated refresh token is still accepted once within this window. */
export const REFRESH_GRACE_MS = 20 * 1000;

/** Lifetime of an emailed password reset link (the email texts say "1 hour"). */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** At most one reset email per user in this time. */
export const RESET_MAIL_COOLDOWN_MS = 5 * 60 * 1000;

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
/** The refresh cookie is only sent to auth endpoints. */
export const ACCESS_COOKIE_PATH = '/api/v1';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/** Admin sessions are short and not renewed. */
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60;
export const ADMIN_COOKIE = 'admin_token';
export const ADMIN_COOKIE_PATH = '/api/v1/admin';

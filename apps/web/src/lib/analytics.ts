import posthog from 'posthog-js';

/**
 * Product analytics (PostHog, through the /ingest-xr proxy in next.config.ts).
 *
 * Privacy: users are known by id only, and events carry no properties of ours — never
 * send emails, names, amounts, descriptions or category names. Without a project token
 * PostHog is not initialized and everything here does nothing.
 */

export type AnalyticsEvent =
  'signed_up' | 'logged_in' | 'transaction_created' | 'monthly_item_created' | 'account_deleted';

// Written out in full: Next.js inlines NEXT_PUBLIC_* only for this exact expression.
const projectToken = () => process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

/** Called once, from instrumentation-client.ts. */
export function initAnalytics() {
  const token = projectToken();
  if (!token) return;
  posthog.init(token, {
    api_host: '/ingest-xr',
    ui_host: 'https://eu.posthog.com',
    defaults: '2026-08-30',
    // Autocapture sends the text and labels of clicked elements, which here are amounts,
    // descriptions and category names. The masks also cover rage and dead clicks.
    autocapture: false,
    mask_all_text: true,
    mask_all_element_attributes: true,
  });
}

/** Links events to the signed-in user (repeated calls with the same id are harmless). */
export function identifyUser(userId: string) {
  if (projectToken()) posthog.identify(userId);
}

export function trackEvent(event: AnalyticsEvent) {
  if (projectToken()) posthog.capture(event);
}

/** Forgets the user on this device (logout, account deletion). */
export function resetAnalytics() {
  if (projectToken()) posthog.reset();
}

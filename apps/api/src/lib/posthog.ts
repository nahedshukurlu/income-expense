import { PostHog } from 'posthog-node';
import type { Env } from '../env.ts';

/** The server's PostHog client, or null when PostHog is not configured. */
export function createPostHog(env: Env): PostHog | null {
  const { NODE_ENV, POSTHOG_PROJECT_TOKEN: token, POSTHOG_HOST: host } = env;
  if (!token || !host) {
    if (NODE_ENV !== 'production') {
      const missing = token ? 'POSTHOG_HOST' : 'POSTHOG_PROJECT_TOKEN';
      console.warn(
        `${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`,
      );
    }
    return null;
  }
  return new PostHog(token, { host, enableExceptionAutocapture: true });
}

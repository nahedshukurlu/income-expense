import posthog from 'posthog-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { identifyUser, initAnalytics, resetAnalytics, trackEvent } from './analytics';

vi.mock('posthog-js', () => ({
  default: { init: vi.fn(), identify: vi.fn(), capture: vi.fn(), reset: vi.fn() },
}));

function callEverything() {
  initAnalytics();
  identifyUser('user-1');
  trackEvent('transaction_created');
  resetAnalytics();
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe('analytics', () => {
  it.each([undefined, ''])('does nothing without a project token (%j)', (token) => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN', token);
    callEverything();
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
    expect(posthog.reset).not.toHaveBeenCalled();
  });

  it('sends only the user id and the event name', () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN', 'phc_test');
    callEverything();
    expect(posthog.identify).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(posthog.capture).toHaveBeenCalledExactlyOnceWith('transaction_created');
    expect(posthog.reset).toHaveBeenCalledOnce();
  });

  it('never collects the text or attributes of elements', () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN', 'phc_test');
    initAnalytics();
    expect(posthog.init).toHaveBeenCalledExactlyOnceWith(
      'phc_test',
      expect.objectContaining({
        api_host: '/ingest-xr',
        autocapture: false,
        mask_all_text: true,
        mask_all_element_attributes: true,
      }),
    );
  });
});

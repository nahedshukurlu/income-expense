/**
 * The token of a password reset link (/reset-password#token=…). It sits in the fragment, so
 * it never reaches a server log, and it is taken out of the address bar before analytics
 * starts (instrumentation-client.ts), so it isn't part of any recorded URL.
 */
let token: string | null = null;

export function captureResetToken() {
  const { pathname, hash } = window.location;
  if (pathname !== '/reset-password' || !hash.startsWith('#token=')) return;
  token = hash.slice('#token='.length);
  window.history.replaceState(window.history.state, '', pathname);
}

export const getResetToken = () => token;

/** For useSyncExternalStore: another link opened in a tab that already shows the page. */
export function subscribeResetToken(onChange: () => void) {
  const handler = () => {
    captureResetToken();
    onChange();
  };
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}

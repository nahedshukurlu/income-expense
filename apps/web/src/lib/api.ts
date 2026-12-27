import { getLocale, getT } from './i18n';

/**
 * Fetch wrapper for the API (same origin: /api/v1/* is rewritten to the Fastify server).
 *
 * Token refresh is single-flight: when several requests get a 401 at the same time,
 * only one POST /auth/refresh is sent; the others wait for it and then retry once.
 */

export const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetworkError() {
    return this.code === 'NETWORK_ERROR';
  }
}

type RefreshResult = 'ok' | 'failed' | 'network';

/** Paths that must never trigger a refresh-and-retry (nor does /admin/*, a separate session). */
const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

let refreshInFlight: Promise<RefreshResult> | null = null;
let sessionEndedHandler: (() => void) | null = null;

/** Called once when the session can't be refreshed (e.g. to redirect to /login). */
export function onSessionEnded(handler: (() => void) | null) {
  sessionEndedHandler = handler;
}

/** Refreshes the session. Concurrent callers share the same in-flight request. */
export function refreshSession(): Promise<RefreshResult> {
  refreshInFlight ??= fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'same-origin',
  })
    .then((res): RefreshResult => (res.ok ? 'ok' : 'failed'))
    .catch((): RefreshResult => 'network')
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Keep the request alive if the page is being closed (used for delayed deletes). */
  keepalive?: boolean;
  signal?: AbortSignal;
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const t = getT();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    return await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      keepalive: opts.keepalive,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', t.errors.network);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  const t = getT();
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string; fields?: Record<string, string> };
    };
    if (body.error?.code) {
      return new ApiError(
        res.status,
        body.error.code,
        body.error.message ?? t.errors.generic,
        body.error.fields,
      );
    }
  } catch {
    // not JSON (e.g. proxy error page)
  }
  return new ApiError(res.status, 'HTTP_ERROR', t.errors.generic);
}

/** Performs a request, transparently refreshing an expired session once. Returns the raw Response. */
export async function apiFetch(path: string, opts: RequestOptions = {}): Promise<Response> {
  const t = getT();
  let res = await send(path, opts);
  if (res.status === 401 && !NO_REFRESH.includes(path) && !path.startsWith('/admin/')) {
    const refreshed = await refreshSession();
    if (refreshed === 'ok') {
      res = await send(path, opts);
    } else if (refreshed === 'network') {
      throw new ApiError(0, 'NETWORK_ERROR', t.errors.network);
    } else {
      sessionEndedHandler?.();
    }
  }
  if (!res.ok) throw await toApiError(res);
  return res;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await apiFetch(path, opts);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401;

export function errorMessage(err: unknown): string {
  const t = getT();
  if (!(err instanceof ApiError)) return t.errors.generic;
  // The API writes its messages in Azerbaijani (often more specific, e.g. with a name);
  // in another language the message for the error code is shown instead.
  if (getLocale() === 'az') return err.message;
  return t.apiErrors[err.code] ?? err.message;
}

/** Test-only: reset module state between tests. */
export function __resetApiStateForTests() {
  refreshInFlight = null;
  sessionEndedHandler = null;
}

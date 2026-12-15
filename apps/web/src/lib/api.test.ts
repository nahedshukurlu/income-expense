import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, __resetApiStateForTests, api, onSessionEnded } from './api';

/** A fake server: data endpoints answer 401 until a refresh has happened. */
function fakeServer(options: { refreshOk?: boolean; refreshDelayMs?: number } = {}) {
  let refreshed = false;
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.endsWith('/auth/refresh')) {
      await new Promise((r) => setTimeout(r, options.refreshDelayMs ?? 10));
      if (options.refreshOk === false) {
        return new Response(JSON.stringify({ error: { code: 'REFRESH_INVALID', message: 'x' } }), {
          status: 401,
        });
      }
      refreshed = true;
      return new Response(JSON.stringify({ user: {} }), { status: 200 });
    }
    if (!refreshed) {
      return new Response(JSON.stringify({ error: { code: 'TOKEN_EXPIRED', message: 'x' } }), {
        status: 401,
      });
    }
    return new Response(JSON.stringify({ url }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, refreshCalls: () => calls.filter((c) => c.endsWith('/auth/refresh')).length };
}

beforeEach(() => __resetApiStateForTests());
afterEach(() => vi.unstubAllGlobals());

describe('single-flight token refresh', () => {
  it('sends exactly one refresh for many parallel 401s and retries every request', async () => {
    const server = fakeServer();
    const results = await Promise.all([
      api('/transactions'),
      api('/stats/months'),
      api('/categories'),
      api('/auth/me'),
    ]);
    expect(server.refreshCalls()).toBe(1);
    expect(results).toHaveLength(4);
    expect(results.map((r) => (r as { url: string }).url)).toEqual([
      '/api/v1/transactions',
      '/api/v1/stats/months',
      '/api/v1/categories',
      '/api/v1/auth/me',
    ]);
  });

  it('ends the session once when the refresh fails', async () => {
    const server = fakeServer({ refreshOk: false });
    const ended = vi.fn();
    onSessionEnded(ended);
    const results = await Promise.allSettled([api('/transactions'), api('/categories')]);
    expect(server.refreshCalls()).toBe(1);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(ended).toHaveBeenCalled();
    const reason = (results[0] as PromiseRejectedResult).reason as ApiError;
    expect(reason).toBeInstanceOf(ApiError);
    expect(reason.status).toBe(401);
  });

  it('never refreshes for the login request itself', async () => {
    const server = fakeServer();
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toBeInstanceOf(ApiError);
    expect(server.refreshCalls()).toBe(0);
  });

  it('turns network failures into a friendly NETWORK_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const err = await api('/transactions').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).isNetworkError).toBe(true);
  });
});

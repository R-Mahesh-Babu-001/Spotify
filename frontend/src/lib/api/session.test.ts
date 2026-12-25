import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { endSession, getAccessToken, lastUserId, refreshSession, startSession, useSession } from './session';

const user = { id: 'me', email: 'me@example.com', display_name: 'Me', role: 'user' } as NonNullable<
  ReturnType<typeof useSession.getState>['user']
>;
const token = { access_token: 'secret-token', expires_in: 600, token_type: 'bearer', user } as Parameters<
  typeof startSession
>[0];
const answer = (response: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(response));
};

beforeEach(() => {
  localStorage.clear();
  useSession.setState({ status: 'checking', user: null });
});
afterEach(() => {
  endSession();
  vi.unstubAllGlobals();
});

it('keeps the user ID on the device, never the token, and removes it at logout', () => {
  startSession(token);
  expect(lastUserId()).toBe('me');
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain('secret-token');
  endSession();
  expect(lastUserId()).toBeNull();
  expect(getAccessToken()).toBeNull();
});

it('stays able to open downloads when the server can’t be reached', async () => {
  localStorage.setItem('lowtide-user', 'me');
  answer(() => Promise.reject(new TypeError('offline')));
  expect(await refreshSession()).toBe(false);
  expect(useSession.getState().status).toBe('unreachable');
  expect(lastUserId()).toBe('me');
});

it('logs in again even if the browser cleared the user ID', async () => {
  answer(() => Promise.resolve(Response.json(token)));
  expect(await refreshSession()).toBe(true);
  expect(useSession.getState().status).toBe('in');
});

it.each([
  [204, null],
  [401, { code: 'session_ended' }],
  [403, { code: 'account_blocked' }],
])('is logged out after answer %i', async (status, body) => {
  localStorage.setItem('lowtide-user', 'me');
  answer(() => Promise.resolve(body ? Response.json(body, { status }) : new Response(null, { status })));
  expect(await refreshSession()).toBe(false);
  expect(useSession.getState().status).toBe('out');
  expect(lastUserId()).toBeNull();
});

it.each([
  ['a Wi-Fi login page', () => new Response('<html>', { status: 200 })],
  ['a proxy that refuses', () => new Response('<html>', { status: 403 })],
  ['a proxy that asks for its own login', () => new Response('<html>', { status: 401 })],
  ['too many requests', () => Response.json({ code: 'rate_limited' }, { status: 429 })],
  ['a server that restarts', () => new Response(null, { status: 502 })],
])('stays logged in after %s', async (_, response) => {
  startSession(token);
  answer(() => Promise.resolve(response()));
  expect(await refreshSession()).toBe(false);
  expect(useSession.getState().status).toBe('in');
  expect(lastUserId()).toBe('me');
});

it('gives up on an answer that never comes, and stays logged in', async () => {
  vi.useFakeTimers();
  startSession(token);
  vi.stubGlobal(
    'fetch',
    (_: string, { signal }: RequestInit = {}) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('Too slow', 'TimeoutError'));
        });
      }),
  );
  const renewed = refreshSession();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(await renewed).toBe(false);
  expect(useSession.getState().status).toBe('in');
  vi.useRealTimers();
});

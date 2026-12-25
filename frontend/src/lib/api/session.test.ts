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

it.each([204, 401, 403])('is logged out after answer %i', async (status) => {
  localStorage.setItem('lowtide-user', 'me');
  answer(() => Promise.resolve(new Response(null, { status })));
  expect(await refreshSession()).toBe(false);
  expect(useSession.getState().status).toBe('out');
  expect(lastUserId()).toBeNull();
});

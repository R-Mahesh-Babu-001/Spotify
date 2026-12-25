import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api, unwrap } from './client';
import { endSession, refreshSession, startSession, useSession } from './session';

const user = { id: 'u1', email: 'mira@example.com', display_name: 'Mira', role: 'user' as const };
const session = (token: string) => ({
  access_token: token,
  token_type: 'bearer' as const,
  expires_in: 900,
  user,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let calls: { path: string; token: string | null }[];
let answer: (path: string, token: string | null) => Response | Promise<Response>;

beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(input, location.origin), init);
    const path = new URL(request.url).pathname;
    const token = request.headers.get('authorization');
    calls.push({ path, token });
    return answer(path, token);
  });
});

afterEach(() => {
  endSession();
  vi.unstubAllGlobals();
});

it('renews an expired token once for many requests and repeats them', async () => {
  startSession(session('old'));
  answer = (path, token) => {
    if (path.endsWith('/refresh')) return json(200, session('new'));
    return token === 'Bearer new' ? json(200, []) : json(401, {});
  };
  await Promise.all([unwrap(api.GET('/api/v1/home')), unwrap(api.GET('/api/v1/home'))]);
  expect(calls.filter(({ path }) => path.endsWith('/refresh'))).toHaveLength(1);
  expect(calls.filter(({ token }) => token === 'Bearer new')).toHaveLength(2);
});

it('logs out when the login has ended, and reports the server’s message', async () => {
  startSession(session('old'));
  answer = () => json(401, { code: 'unauthorized', detail: 'Please log in.', status: 401, title: 'Unauthorized' });
  await expect(unwrap(api.GET('/api/v1/home'))).rejects.toThrow('Please log in.');
  expect(useSession.getState()).toMatchObject({ status: 'out', user: null });
});

it('stays logged in when the server cannot be reached', async () => {
  startSession(session('old'));
  answer = () => Promise.reject(new TypeError('offline'));
  expect(await refreshSession()).toBe(false);
  expect(useSession.getState().status).toBe('in');
});

it('never writes the token to browser storage', () => {
  startSession(session('secret-token'));
  expect(JSON.stringify([Object.values(localStorage), Object.values(sessionStorage)])).not.toContain('secret-token');
});

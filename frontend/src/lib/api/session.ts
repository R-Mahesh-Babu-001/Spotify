import { create } from 'zustand';
import type { components } from './schema';

export type User = components['schemas']['UserOut'];
type AccessToken = components['schemas']['AccessToken'];

type SessionState = {
  /** `checking` until the first refresh answers; `unreachable` when the server did not answer at all. */
  status: 'checking' | 'in' | 'out' | 'unreachable';
  user: User | null;
};

/** Who is logged in. The refresh token is in a cookie that scripts cannot read. */
export const useSession = create<SessionState>()(() => ({ status: 'checking', user: null }));

/** In memory only, so nothing that reads storage can steal it. */
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

/* Only the ID: enough to find the downloads of whoever was logged in, when the server can't be asked. */
const LAST_USER_KEY = 'lowtide-user';

export function lastUserId(): string | null {
  return localStorage.getItem(LAST_USER_KEY);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function startSession(token: AccessToken): void {
  accessToken = token.access_token;
  localStorage.setItem(LAST_USER_KEY, token.user.id);
  useSession.setState({ status: 'in', user: token.user });
}

export function endSession(): void {
  accessToken = null;
  localStorage.removeItem(LAST_USER_KEY);
  useSession.setState({ status: 'out', user: null });
}

/**
 * Runs when the person who was logged in is gone: logged out, blocked, expired, or replaced by somebody
 * else in another tab. Whatever is kept in memory for a person must be cleared here.
 */
export function onUserChange(run: () => void): void {
  useSession.subscribe(({ user }, before) => {
    if (before.user && before.user.id !== user?.id) run();
  });
}

const GIVE_UP_AFTER_MS = 20_000;
const WAIT_FOR_OTHER_TAB_MS = 5_000;

/** Only our own server can end a login. A Wi-Fi login page or a proxy can answer 401 and 403 too. */
async function hasEnded(response: Response): Promise<boolean> {
  if (response.status === 204) return true; // Nobody is logged in here.
  if (response.status !== 401 && response.status !== 403) return false;
  const problem = (await response.json()) as { code?: unknown } | null;
  return typeof problem?.code === 'string';
}

async function requestRefresh(): Promise<boolean> {
  const stop = new AbortController();
  const timer = setTimeout(() => {
    stop.abort();
  }, GIVE_UP_AFTER_MS);
  try {
    const response = await fetch('/api/v1/auth/refresh', { method: 'POST', signal: stop.signal });
    if (response.status === 200) {
      startSession((await response.json()) as AccessToken);
      return true;
    }
    if (await hasEnded(response)) {
      endSession();
      return false;
    }
  } catch {
    // Offline, too slow, or the server is down. The login may still be valid.
  } finally {
    clearTimeout(timer);
    stop.abort(); // An answer that nobody reads would keep its connection busy.
  }
  if (useSession.getState().status === 'checking') useSession.setState({ status: 'unreachable' });
  return false;
}

/** Tabs share the cookie, so they renew it one after the other. A tab that hangs is not waited for. */
async function inTurn(): Promise<boolean> {
  if (!('locks' in navigator)) return requestRefresh();
  const signal = AbortSignal.timeout(WAIT_FOR_OTHER_TAB_MS);
  try {
    return await navigator.locks.request('lowtide-refresh', { signal }, requestRefresh);
  } catch {
    return requestRefresh();
  }
}

/** Many requests can need a new token at once. They share one refresh. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= inTurn().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

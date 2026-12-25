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

export function getAccessToken(): string | null {
  return accessToken;
}

export function startSession(token: AccessToken): void {
  accessToken = token.access_token;
  useSession.setState({ status: 'in', user: token.user });
}

export function endSession(): void {
  accessToken = null;
  useSession.setState({ status: 'out', user: null });
}

async function requestRefresh(): Promise<boolean> {
  try {
    const response = await fetch('/api/v1/auth/refresh', { method: 'POST' });
    if (response.ok) {
      startSession((await response.json()) as AccessToken);
      return true;
    }
    if (response.status < 500) {
      endSession();
      return false;
    }
  } catch {
    // Offline or the server is down. The login may still be valid.
  }
  if (useSession.getState().status === 'checking') useSession.setState({ status: 'unreachable' });
  return false;
}

/** Many requests can need a new token at once. They share one refresh. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= requestRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

import createClient from 'openapi-fetch';
import type { components, paths } from './schema';
import { getAccessToken, refreshSession, useSession } from './session';

export type Problem = components['schemas']['Problem'];

function withToken(request: Request): Request {
  const token = getAccessToken();
  if (token) request.headers.set('Authorization', `Bearer ${token}`);
  return request;
}

/** Adds the access token. When it has expired, gets a new one and tries once more. */
async function authorizedFetch(request: Request): Promise<Response> {
  const isAuth = new URL(request.url).pathname.startsWith('/api/v1/auth/');
  if (isAuth) return globalThis.fetch(request);
  const second = request.clone();
  const userId = useSession.getState().user?.id;
  const response = await globalThis.fetch(withToken(request));
  if (response.status !== 401) return response;
  // Somebody else can be logged in by now, in another tab. This request is not theirs.
  const again = (await refreshSession()) && useSession.getState().user?.id === userId;
  return again ? globalThis.fetch(withToken(second)) : response;
}

// Same origin: Vite proxies the API in development. In production the API serves the app itself.
export const api = createClient<paths>({ baseUrl: window.location.origin, fetch: authorizedFetch });

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fields: NonNullable<Problem['errors']>;

  constructor(problem: Partial<Problem>, status: number) {
    super(problem.detail ?? 'Something went wrong. Please try again.');
    this.code = problem.code ?? 'unknown';
    this.status = status;
    this.fields = problem.errors ?? [];
  }
}

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Returns the data, or throws an ApiError with the server's own message. */
export async function unwrap<T>(result: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await result;
  if (!response.ok) {
    throw new ApiError(typeof error === 'object' && error ? error : {}, response.status);
  }
  return data as T;
}

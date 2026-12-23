import createClient from 'openapi-fetch';
import type { paths } from './schema';

// Same origin: Vite proxies the API in development and nginx does in production.
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  // Look fetch up per call so tests can replace it.
  fetch: (request) => globalThis.fetch(request),
});

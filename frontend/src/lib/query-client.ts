import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  // 'always': without a connection a page or a change says so at once, instead of waiting without end.
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
  });
}

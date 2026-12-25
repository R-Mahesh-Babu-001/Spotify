import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type ReadinessReport = components['schemas']['ReadinessReport'];

export function useReadiness() {
  return useQuery({
    queryKey: ['readiness'],
    queryFn: async ({ signal }): Promise<ReadinessReport> => {
      const { data, error, response } = await api.GET('/ready', { signal });
      if (data) return data;
      // A 503 still carries a report. A proxy error page does not.
      if (response.status === 503 && typeof error === 'object' && 'checks' in error) return error;
      throw new Error(`Status request failed with ${String(response.status)}`);
    },
    // Each check asks the database, which could never sleep if a forgotten tab repeated it.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

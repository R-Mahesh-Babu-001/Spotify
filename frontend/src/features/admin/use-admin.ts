import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { showToast } from '@/components/ui/toast-store';
import { appName } from '@/features/shell/app-config';
import { api, ApiError, unwrap } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useCan } from './access';

export type Schemas = components['schemas'];

export function problemText(error: unknown): string {
  return error instanceof ApiError ? error.message : `Couldn’t reach ${appName()}. Check your connection.`;
}

type Options<R, V> = {
  /** Shown when it worked. */
  success?: string | ((result: R, input: V) => string);
  onSuccess?: (result: R, input: V) => void;
  /** Leave out to refresh everything: a change here can show up on any page. */
  refresh?: QueryKey;
  /** The form shows the problem itself. */
  quiet?: boolean;
};

/** One change by an admin: runs it, says what happened, and refreshes what is on screen. */
export function useAction<V = void, R = unknown>(run: (input: V) => Promise<R>, options: Options<R, V> = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result, input) => {
      const { success, refresh } = options;
      void client.invalidateQueries(refresh ? { queryKey: refresh } : {});
      if (success)
        showToast({
          message: typeof success === 'function' ? success(result, input) : success,
        });
      options.onSuccess?.(result, input);
    },
    onError: (error) => {
      if (!options.quiet) showToast({ tone: 'error', message: problemText(error) });
    },
  });
}

export function useNewRequests() {
  return useQuery({
    queryKey: ['admin', 'requests', 'count'],
    enabled: useCan('editor'),
    queryFn: () => unwrap(api.GET('/api/v1/admin/requests/count')),
  });
}

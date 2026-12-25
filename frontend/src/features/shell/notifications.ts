import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api/client';

const unread = ['notifications', 'unread'];

export function useUnread(): number {
  const { data } = useQuery({
    queryKey: unread,
    // Asked again when a page with the bell opens, not on a timer: the database may sleep.
    staleTime: 60_000,
    queryFn: () => unwrap(api.GET('/api/v1/notifications/unread')),
  });
  return data?.count ?? 0;
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications', 'list'],
    staleTime: 0,
    queryFn: () => unwrap(api.GET('/api/v1/notifications')),
  });
}

export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/notifications/read')),
    onSuccess: () => {
      client.setQueryData(unread, { count: 0 });
    },
  });
}

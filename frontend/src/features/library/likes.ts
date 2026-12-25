import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import { api, unwrap } from '@/lib/api/client';

const KEY = ['likes', 'ids'];

function useLikedIds() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/v1/likes/ids')),
    staleTime: Infinity,
  });
}

export function useIsLiked(trackId: string): boolean {
  return useLikedIds().data?.includes(trackId) ?? false;
}

/** Changes the heart at once, and puts it back with a message when saving fails. */
export function useToggleLike() {
  const client = useQueryClient();
  const change = useMutation({
    // One after the other, so quick taps end in the right state.
    scope: { id: 'likes' },
    mutationFn: ({ track, like }: { track: TrackSummary; like: boolean }) => {
      const path = { params: { path: { song_id: track.id } } };
      return unwrap(
        like ? api.PUT('/api/v1/likes/{song_id}', path) : api.DELETE('/api/v1/likes/{song_id}', path),
      );
    },
    onMutate: async ({ track, like }) => {
      await client.cancelQueries({ queryKey: KEY });
      client.setQueryData<string[]>(KEY, (ids = []) =>
        like ? [track.id, ...ids] : ids.filter((id) => id !== track.id),
      );
    },
    onError: (_, { track, like }) => {
      client.setQueryData<string[]>(KEY, (ids = []) =>
        like ? ids.filter((id) => id !== track.id) : [track.id, ...ids],
      );
      showToast({ tone: 'error', message: `Couldn’t save your like for ${track.title}. Check your connection.` });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['library'] });
      void client.invalidateQueries({ queryKey: ['collection', 'liked'] });
    },
  });
  return (track: TrackSummary) => {
    const like = !(client.getQueryData<string[]>(KEY)?.includes(track.id) ?? false);
    change.mutate({ track, like });
  };
}

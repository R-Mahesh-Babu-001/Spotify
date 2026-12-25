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

function changed(ids: readonly string[], id: string, like: boolean): string[] {
  const others = ids.filter((other) => other !== id);
  return like ? [id, ...others] : others;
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
      // Without the list, one song in it would look like the only liked one.
      if (!client.getQueryData(KEY)) return { shown: false };
      await client.cancelQueries({ queryKey: KEY });
      client.setQueryData<string[]>(KEY, (ids) => ids && changed(ids, track.id, like));
      return { shown: true };
    },
    onError: (_, { track, like }, context) => {
      if (context?.shown) client.setQueryData<string[]>(KEY, (ids) => ids && changed(ids, track.id, !like));
      showToast({ tone: 'error', message: `Couldn’t save your like for ${track.title}. Check your connection.` });
    },
    onSuccess: (_, { track, like }, { shown }) => {
      if (!shown && client.getQueryData(KEY)) {
        client.setQueryData<string[]>(KEY, (ids) => ids && changed(ids, track.id, like));
      } else if (!shown) {
        // Starts loading again: an answer that is still on its way may not know this like.
        void client.resetQueries({ queryKey: KEY });
      }
      void client.invalidateQueries({ queryKey: ['library'] });
      void client.invalidateQueries({ queryKey: ['collection', 'liked'] });
    },
  });
  return (track: TrackSummary) => {
    const like = !(client.getQueryData<string[]>(KEY)?.includes(track.id) ?? false);
    change.mutate({ track, like });
  };
}

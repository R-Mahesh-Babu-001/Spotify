import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import { api, ApiError, unwrap } from '@/lib/api/client';
import { type Collection, collectionKey } from '@/features/collection/use-collection';
import type { components } from '@/lib/api/schema';

export type LibraryItem = components['schemas']['LibraryItem'];
export type PlaylistDetails = { title: string; description: string; is_public: boolean };

export function useLibrary() {
  return useQuery({ queryKey: ['library'], queryFn: () => unwrap(api.GET('/api/v1/library')) });
}

const at = (id: string) => ({ params: { path: { playlist_id: id } } });

function refresh(client: QueryClient, id: string) {
  void client.invalidateQueries({ queryKey: ['library'] });
  void client.invalidateQueries({ queryKey: collectionKey('playlist', id) });
}

export function useCreatePlaylist() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ details, songId }: { details: PlaylistDetails; songId?: string | undefined }) =>
      unwrap(api.POST('/api/v1/playlists', { body: { ...details, song_id: songId ?? null } })),
    onSuccess: ({ id }) => {
      refresh(client, id);
    },
  });
}

export function useUpdatePlaylist(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (details: PlaylistDetails) =>
      unwrap(api.PATCH('/api/v1/playlists/{playlist_id}', { ...at(id), body: details })),
    onSuccess: () => {
      refresh(client, id);
    },
  });
}

export function useDeletePlaylist(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/playlists/{playlist_id}', at(id))),
    onSuccess: () => {
      client.removeQueries({ queryKey: collectionKey('playlist', id) });
      void client.invalidateQueries({ queryKey: ['library'] });
    },
  });
}

export function useAddToPlaylist() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, song, position }: { id: string; song: TrackSummary; position?: number }) =>
      unwrap(
        api.POST('/api/v1/playlists/{playlist_id}/songs', {
          ...at(id),
          body: { song_id: song.id, position: position ?? null },
        }),
      ),
    onSuccess: (_, { id }) => {
      refresh(client, id);
    },
  });
}

type SongsChange = { songs: TrackSummary[]; save: () => Promise<unknown>; failed: string };

/** The songs as they were before the first change that is not saved yet, by playlist. */
const unchanged = new Map<string, TrackSummary[]>();

/** Shows the new list at once, saves it, and goes back to the server's version if that fails. */
export function useChangeSongs(id: string) {
  const client = useQueryClient();
  const key = collectionKey('playlist', id);
  // A change that is just ending still counts.
  const isLast = () => client.isMutating({ predicate: (m) => m.options.scope?.id === `playlist-${id}` }) === 1;
  return useMutation({
    scope: { id: `playlist-${id}` },
    mutationFn: ({ save }: SongsChange) => save(),
    onMutate: async ({ songs }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Collection>(key)?.songs;
      if (before && !unchanged.has(id)) unchanged.set(id, before);
      client.setQueryData<Collection>(key, (old) => old && { ...old, songs });
    },
    onError: (error, { failed }) => {
      const reason = error instanceof ApiError ? error.message : 'Check your connection.';
      showToast({ tone: 'error', message: `${failed} ${reason}` });
      // Without a connection the server's version can't be loaded.
      const songs = unchanged.get(id);
      if (songs && isLast()) client.setQueryData<Collection>(key, (old) => old && { ...old, songs });
    },
    onSettled: () => {
      // Not while another change is waiting, which the answer would not include yet.
      if (!isLast()) return;
      unchanged.delete(id);
      refresh(client, id);
    },
  });
}

export const saveOrder = (id: string, songs: TrackSummary[]) =>
  unwrap(
    api.PUT('/api/v1/playlists/{playlist_id}/order', {
      ...at(id),
      body: { song_ids: songs.map((song) => song.id) },
    }),
  );

export const removeSong = (id: string, songId: string) =>
  unwrap(
    api.DELETE('/api/v1/playlists/{playlist_id}/songs/{song_id}', {
      params: { path: { playlist_id: id, song_id: songId } },
    }),
  );

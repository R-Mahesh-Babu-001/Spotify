import { useQuery } from '@tanstack/react-query';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork, toTrack } from '@/lib/api/mappers';
import type { components } from '@/lib/api/schema';

type Answer = components['schemas']['CollectionOut'];
export type CollectionKind = Answer['kind'];
export type Collection = {
  kind: CollectionKind;
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  artwork: ArtworkSource | null;
  isMine: boolean;
  isPublic: boolean;
  songs: TrackSummary[];
};

function request(kind: CollectionKind, id: string): Promise<Answer> {
  switch (kind) {
    case 'playlist':
      return unwrap(api.GET('/api/v1/playlists/{playlist_id}', { params: { path: { playlist_id: id } } }));
    case 'album':
      return unwrap(api.GET('/api/v1/albums/{album_id}', { params: { path: { album_id: id } } }));
    case 'artist':
      return unwrap(api.GET('/api/v1/artists/{artist_id}', { params: { path: { artist_id: id } } }));
    case 'genre':
      return unwrap(api.GET('/api/v1/genres/{slug}', { params: { path: { slug: id } } }));
    case 'liked':
      return unwrap(api.GET('/api/v1/likes'));
    case 'recent':
      return unwrap(api.GET('/api/v1/history'));
  }
}

export const collectionKey = (kind: CollectionKind, id: string) => ['collection', kind, id];

/** `id` is the slug of a genre, and "me" for liked songs and recently played. */
export async function fetchCollection(kind: CollectionKind, id: string): Promise<Collection> {
  const answer = await request(kind, id);
  return {
    kind,
    id,
    title: answer.title,
    subtitle: answer.subtitle ?? null,
    description: answer.description ?? null,
    artwork: toArtwork(answer.artwork),
    isMine: answer.is_mine,
    isPublic: answer.is_public,
    songs: answer.songs.map(toTrack),
  };
}

export function useCollection(kind: CollectionKind, id: string) {
  return useQuery({ queryKey: collectionKey(kind, id), queryFn: () => fetchCollection(kind, id) });
}

/** Where a collection lives in the app. */
export function collectionPath(kind: CollectionKind, id: string): string {
  return kind === 'liked' || kind === 'recent' ? `/${kind}` : `/${kind}/${id}`;
}

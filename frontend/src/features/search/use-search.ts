import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import { fetchCollection } from '@/features/collection/use-collection';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork, toTrack } from '@/lib/api/mappers';
import type { RecentSearch } from './recent-searches';

export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return settled;
}

export function useSearch(text: string) {
  return useQuery({
    queryKey: ['search', text],
    enabled: text !== '',
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const found = await unwrap(api.GET('/api/v1/search', { params: { query: { q: text } }, signal }));
      return {
        songs: found.songs.map(toTrack),
        artists: found.artists.map((artist) => ({ ...artist, artwork: toArtwork(artist.artwork) })),
        albums: found.albums.map((album) => ({ ...album, artwork: toArtwork(album.artwork) })),
      };
    },
  });
}

export const genresKey = ['genres'];

export function useGenres() {
  return useQuery({
    queryKey: genresKey,
    queryFn: async () =>
      (await unwrap(api.GET('/api/v1/genres'))).map((genre) => ({ ...genre, artwork: toArtwork(genre.artwork) })),
  });
}

type RecentDetails = { artwork: Record<string, ArtworkSource | null>; songs: Record<string, TrackSummary> };

/** Fresh images, and the songs themselves so that they can be played. */
export function useRecentDetails(items: readonly RecentSearch[]) {
  return useQuery({
    queryKey: ['recent-searches', items.map((item) => item.id)],
    enabled: items.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<RecentDetails> => {
      const ids = items.filter((item) => item.kind === 'song').map((item) => item.id);
      const [songs, others] = await Promise.all([
        ids.length > 0 ? unwrap(api.POST('/api/v1/songs/lookup', { body: { ids } })) : [],
        Promise.all(
          items.flatMap(({ kind, id }) =>
            kind === 'song'
              ? []
              : fetchCollection(kind, id)
                  .then(({ artwork, songs: [first] }) => [id, artwork ?? first?.artwork ?? null] as const)
                  .catch(() => [id, null] as const),
          ),
        ),
      ]);
      const tracks = songs.map(toTrack);
      return {
        songs: Object.fromEntries(tracks.map((track) => [track.id, track])),
        artwork: Object.fromEntries([...others, ...tracks.map((track) => [track.id, track.artwork] as const)]),
      };
    },
  });
}

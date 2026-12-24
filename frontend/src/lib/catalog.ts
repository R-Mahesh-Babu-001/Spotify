import { createContext, use } from 'react';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';

/** An album or a playlist, with what a tile or a page header needs. */
export type Collection = {
  id: string;
  kind: 'album' | 'playlist';
  title: string;
  /** Artist for an album, a short description for a playlist. */
  subtitle: string;
  year: number | null;
  covers: readonly (ArtworkSource | null)[];
  /** Main color of the cover, extracted when it is processed. */
  tint: string | null;
  trackIds: readonly string[];
};

export type Genre = { slug: string; name: string; color: string };

export type HomeFeed = {
  resume: { collection: Collection; tracks: TrackSummary[]; index: number; positionMs: number } | null;
  recent: Collection[];
  releases: Collection[];
  mixes: Collection[];
  genres: Genre[];
};

export type SearchResults = { tracks: TrackSummary[]; albums: Collection[]; playlists: Collection[] };

export type TrackDetails = {
  url: string;
  peaks: readonly number[] | null;
  lyrics: readonly { timeMs: number | null; text: string }[];
};

/** Everything the listener screens read. One implementation per backend. */
export type Catalog = {
  home: () => Promise<HomeFeed>;
  collection: (kind: Collection['kind'], id: string) => Promise<{ collection: Collection; tracks: TrackSummary[] } | null>;
  search: (query: string) => Promise<SearchResults>;
  genre: (slug: string) => Promise<{ genre: Genre; tracks: TrackSummary[] } | null>;
  genres: () => Promise<Genre[]>;
  library: () => Promise<{ albums: Collection[]; playlists: Collection[]; tracks: TrackSummary[] }>;
  /** A playable address. It may expire, so ask again instead of storing it. */
  trackDetails: (trackId: string) => Promise<TrackDetails>;
};

export const CatalogContext = createContext<Catalog | null>(null);

export function useCatalog(): Catalog {
  const catalog = use(CatalogContext);
  if (!catalog) throw new Error('No catalog provided');
  return catalog;
}

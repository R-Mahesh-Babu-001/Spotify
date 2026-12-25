import { useQuery } from '@tanstack/react-query';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import { player } from '@/features/player/player-engine';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork, toTrack } from '@/lib/api/mappers';
import type { components } from '@/lib/api/schema';

type Section = components['schemas']['HomeSectionOut'];

export type HomeCard = {
  id: string;
  title: string;
  subtitle: string;
  artwork: ArtworkSource | null;
  /** Playlists open their page, songs play. */
  action: string | (() => void);
};
export type HomeSection = { kind: Section['kind']; id: string; title: string; cards: HomeCard[] };

function toSection(section: Section): HomeSection {
  const tracks: TrackSummary[] = section.songs.map(toTrack);
  const songs = tracks.map((track, index) => ({
    id: track.id,
    title: track.title,
    subtitle: track.artists[0]?.name ?? '',
    artwork: track.artwork,
    action: () => {
      player.playTracks(tracks, index, { kind: 'section', id: section.id, title: section.title });
    },
  }));
  const playlists = section.playlists.map((playlist) => ({
    id: playlist.id,
    title: playlist.title,
    subtitle: playlist.subtitle,
    artwork: toArtwork(playlist.artwork),
    action: `/playlist/${playlist.id}`,
  }));
  return { kind: section.kind, id: section.id, title: section.title, cards: [...songs, ...playlists] };
}

export function useHome() {
  return useQuery({
    queryKey: ['home'],
    queryFn: async () => (await unwrap(api.GET('/api/v1/home'))).map(toSection),
  });
}

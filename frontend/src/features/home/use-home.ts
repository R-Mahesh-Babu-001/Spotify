import { useQuery } from '@tanstack/react-query';
import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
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
  play: () => void;
};
export type HomeSection = { kind: Section['kind']; id: string; title: string; cards: HomeCard[] };

async function playPlaylist(id: string, title: string): Promise<void> {
  try {
    const playlist = await unwrap(
      api.GET('/api/v1/playlists/{playlist_id}', { params: { path: { playlist_id: id } } }),
    );
    if (playlist.songs.length > 0) player.playTracks(playlist.songs.map(toTrack), 0, id);
    else showToast({ message: `${title} has no songs yet.` });
  } catch {
    showToast({ tone: 'error', message: `Couldn’t open ${title}. Check your connection.` });
  }
}

function toSection(section: Section): HomeSection {
  const tracks: TrackSummary[] = section.songs.map(toTrack);
  const songs = tracks.map((track, index) => ({
    id: track.id,
    title: track.title,
    subtitle: track.artists[0]?.name ?? '',
    artwork: track.artwork,
    play: () => {
      player.playTracks(tracks, index, section.id);
    },
  }));
  const playlists = section.playlists.map((playlist) => ({
    id: playlist.id,
    title: playlist.title,
    subtitle: playlist.subtitle,
    artwork: toArtwork(playlist.artwork),
    play: () => {
      void playPlaylist(playlist.id, playlist.title);
    },
  }));
  return { kind: section.kind, id: section.id, title: section.title, cards: [...songs, ...playlists] };
}

export function useHome() {
  return useQuery({
    queryKey: ['home'],
    queryFn: async () => (await unwrap(api.GET('/api/v1/home'))).map(toSection),
  });
}

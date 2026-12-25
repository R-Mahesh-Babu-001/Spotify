import type { ArtworkSource, TrackSummary } from '@/components/music/types';
import type { components } from './schema';

type Schemas = components['schemas'];

export function toArtwork(artwork: Schemas['Artwork'] | null): ArtworkSource | null {
  if (!artwork) return null;
  const { small, medium, large } = artwork;
  return { src: medium, srcSet: `${small} 128w, ${medium} 320w, ${large} 640w` };
}

export function toTrack(song: Schemas['SongOut']): TrackSummary {
  return {
    id: song.id,
    title: song.title,
    artists: [song.artist],
    album: song.album,
    durationMs: song.duration_ms ?? 0,
    explicit: song.explicit,
    available: true,
    downloadable: song.allow_download,
    artwork: toArtwork(song.artwork),
  };
}

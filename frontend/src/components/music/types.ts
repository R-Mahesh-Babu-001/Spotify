/** What the music components need to draw. Feature code maps API responses to these. */
export type ArtworkSource = {
  src: string;
  /** Other sizes, in `srcset` format. */
  srcSet?: string;
  /** Main color, used to tint surfaces around the image. */
  tint?: string;
};

export type NamedRef = { id: string; name: string };

export type TrackSummary = {
  id: string;
  title: string;
  artists: readonly NamedRef[];
  album: NamedRef | null;
  durationMs: number;
  explicit: boolean;
  /** False when the track was unpublished or is still processing. */
  available: boolean;
  artwork: ArtworkSource | null;
};

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'loading';

export type DownloadStatus =
  | { state: 'none' }
  | { state: 'queued' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded' }
  | { state: 'failed' };

export function artistNames(artists: readonly NamedRef[]): string {
  return artists.map((artist) => artist.name).join(', ');
}

import { create } from 'zustand';
import type { PlaybackStatus, TrackSummary } from '@/components/music/types';

export type SourceKind =
  | 'playlist'
  | 'album'
  | 'artist'
  | 'genre'
  | 'liked'
  | 'recent'
  | 'section'
  | 'downloads'
  | 'search'
  | 'song';

/** Where the queue came from. Shown in the player and used to mark what is playing. */
export type PlaySource = { kind: SourceKind; id: string; title: string };

export type StreamLink = {
  /** A signed address that stops working at `expiresAt` (milliseconds since 1970). */
  url: string;
  expiresAt: number;
};

/** Why nothing is heard although the listener pressed play. */
export type PlayerNotice = 'offline' | 'slow' | null;

export type QueueEntry = { entryId: string; track: TrackSummary };
export type RepeatMode = 'off' | 'all' | 'one';

export type PlayerState = {
  queue: readonly QueueEntry[];
  index: number;
  source: PlaySource | null;
  status: PlaybackStatus;
  positionMs: number;
  durationMs: number;
  notice: PlayerNotice;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
};

/** Read with selectors. Only the player engine writes here. */
export const usePlayerStore = create<PlayerState>()(() => ({
  queue: [],
  index: 0,
  source: null,
  status: 'idle',
  positionMs: 0,
  durationMs: 0,
  notice: null,
  volume: 0.8,
  muted: false,
  shuffle: false,
  repeat: 'off',
}));

export function selectTrack(state: PlayerState): TrackSummary | null {
  return state.queue[state.index]?.track ?? null;
}

/** The status of one track: idle unless it is the current one. */
export function useTrackStatus(trackId: string): PlaybackStatus {
  return usePlayerStore((state) => (selectTrack(state)?.id === trackId ? state.status : 'idle'));
}

export function useIsSourcePlaying(kind: SourceKind, id: string): boolean {
  return usePlayerStore(
    (state) =>
      state.source?.kind === kind &&
      state.source.id === id &&
      (state.status === 'playing' || state.status === 'loading'),
  );
}

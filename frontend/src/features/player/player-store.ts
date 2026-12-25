import { create } from 'zustand';
import type { PlaybackStatus, TrackSummary } from '@/components/music/types';

export type TrackDetails = {
  /** A signed address that stops working at `expiresAt` (milliseconds since 1970). */
  url: string;
  expiresAt: number;
  lyrics: readonly { timeMs: number | null; text: string }[];
};

export type QueueEntry = { entryId: string; track: TrackSummary };
export type RepeatMode = 'off' | 'all' | 'one';

export type PlayerState = {
  queue: readonly QueueEntry[];
  index: number;
  /** Where the queue came from, so its tile can show that it is playing. */
  sourceId: string | null;
  status: PlaybackStatus;
  positionMs: number;
  durationMs: number;
  details: TrackDetails | null;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
};

/** Read with selectors. Only the player engine writes here. */
export const usePlayerStore = create<PlayerState>()(() => ({
  queue: [],
  index: 0,
  sourceId: null,
  status: 'idle',
  positionMs: 0,
  durationMs: 0,
  details: null,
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

export function useIsSourcePlaying(sourceId: string): boolean {
  return usePlayerStore(
    (state) => state.sourceId === sourceId && (state.status === 'playing' || state.status === 'loading'),
  );
}

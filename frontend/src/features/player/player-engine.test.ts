import { beforeEach, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { PlayerEngine } from './player-engine';
import { selectTrack, usePlayerStore } from './player-store';

/** jsdom has no media playback, so this stands in for the audio element. */
class FakeAudio extends EventTarget {
  currentTime = 0;
  duration = 200;
  volume = 1;
  muted = false;
  seeking = false;
  ended = false;
  preload = '';
  src: string | null = null;
  play = vi.fn(() => {
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  });
  pause = vi.fn();
  getAttribute = () => this.src;
  removeAttribute = () => {
    this.src = null;
  };
  report(seconds: number) {
    this.currentTime = seconds;
    this.dispatchEvent(new Event('timeupdate'));
  }
}

const tracks = ['a', 'b', 'c', 'd'].map(
  (id): TrackSummary => ({
    id,
    title: id,
    artists: [],
    album: null,
    durationMs: 200_000,
    explicit: false,
    available: true,
    artwork: null,
  }),
);

const initial = usePlayerStore.getState();
const load = vi.fn((id: string) => Promise.resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000, lyrics: [] }));
let audio: FakeAudio;
let engine: PlayerEngine;

const state = () => usePlayerStore.getState();
const queueIds = () => state().queue.map((entry) => entry.track.id);

/** Lets the pending load finish, then reports the audio as readable. */
async function settle() {
  await vi.waitFor(() => {
    expect(state().details).not.toBeNull();
  });
  audio.dispatchEvent(new Event('loadedmetadata'));
}

beforeEach(() => {
  usePlayerStore.setState(initial, true);
  load.mockClear();
  audio = new FakeAudio();
  engine = new PlayerEngine(audio as unknown as HTMLAudioElement);
  engine.connect(load);
});

it('plays the chosen track and reports progress', async () => {
  engine.playTracks(tracks, 1, 'album');
  expect(state().status).toBe('loading');
  await settle();
  expect(audio.src).toBe('blob:b');
  expect(state().status).toBe('playing');
  audio.report(12);
  expect(state().positionMs).toBe(12_000);
});

it('starts the next track at the beginning, even if the old one reports late', async () => {
  engine.playTracks(tracks);
  await settle();
  audio.report(96);
  engine.next();
  audio.report(96);
  expect(state().positionMs).toBe(0);
  audio.currentTime = 0;
  await settle();
  expect(audio.currentTime).toBe(0);
  expect(selectTrack(state())?.id).toBe('b');
});

it('restores a session paused, at its position', async () => {
  engine.restore(tracks, 2, 84_000, 'album');
  await settle();
  expect(audio.play).not.toHaveBeenCalled();
  expect(audio.currentTime).toBe(84);
  expect(state()).toMatchObject({ status: 'paused', positionMs: 84_000, index: 2 });
});

it('ignores a slow answer for a track that was skipped', async () => {
  let answer: (() => void) | undefined;
  load.mockImplementationOnce(
    (id) =>
      new Promise((resolve) => {
        answer = () => {
          resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000, lyrics: [] });
        };
      }),
  );
  engine.playTracks(tracks);
  engine.next();
  await settle();
  answer?.();
  await Promise.resolve();
  expect(audio.src).toBe('blob:b');
});

it('goes back to the start of the song first, then to the previous song', async () => {
  engine.playTracks(tracks, 1);
  await settle();
  audio.report(30);
  engine.previous();
  expect(state()).toMatchObject({ index: 1, positionMs: 0 });
  engine.previous();
  expect(state().index).toBe(0);
});

it('stops after the last track, or starts over when the queue repeats', async () => {
  engine.playTracks(tracks, 3);
  await settle();
  audio.dispatchEvent(new Event('ended'));
  expect(state()).toMatchObject({ status: 'paused', index: 3, positionMs: 0 });
  engine.cycleRepeat();
  audio.dispatchEvent(new Event('ended'));
  expect(state().index).toBe(0);
});

it('keeps the current song when shuffling, and restores the order afterwards', () => {
  engine.playTracks(tracks, 1);
  engine.toggleShuffle();
  expect(selectTrack(state())?.id).toBe('b');
  expect([...queueIds()].sort()).toEqual(['a', 'b', 'c', 'd']);
  engine.toggleShuffle();
  expect(queueIds()).toEqual(['a', 'b', 'c', 'd']);
  expect(selectTrack(state())?.id).toBe('b');
});

it('edits the queue without changing what is playing', () => {
  engine.playTracks(tracks, 1);
  const [first, , , last] = state().queue;
  if (!first || !last) throw new Error('queue is too short');
  const undo = engine.removeEntry(first.entryId);
  expect(queueIds()).toEqual(['b', 'c', 'd']);
  expect(selectTrack(state())?.id).toBe('b');
  undo();
  expect(queueIds()).toEqual(['a', 'b', 'c', 'd']);
  engine.moveEntry(last.entryId, first.entryId);
  expect(queueIds()).toEqual(['d', 'a', 'b', 'c']);
  expect(selectTrack(state())?.id).toBe('b');
});

it('offers to try again when a song cannot be loaded', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  engine.playTracks(tracks);
  await vi.waitFor(() => {
    expect(state().status).toBe('paused');
  });
  engine.play();
  await settle();
  expect(audio.src).toBe('blob:a');
});

it('gets a new address when the old one has expired, at the same position', async () => {
  engine.playTracks(tracks, 0);
  await settle();
  engine.pause();
  usePlayerStore.setState({
    positionMs: 40_000,
    details: { url: 'blob:a', expiresAt: Date.now() - 1, lyrics: [] },
  });
  load.mockClear();
  engine.play();
  expect(load).toHaveBeenCalledOnce();
  await settle();
  expect(audio.currentTime).toBe(40);
});

it('forgets everything at logout', async () => {
  engine.playTracks(tracks, 0);
  await settle();
  engine.clear();
  expect(state()).toMatchObject({ queue: [], status: 'idle', positionMs: 0, details: null });
  expect(audio.src).toBeNull();
});

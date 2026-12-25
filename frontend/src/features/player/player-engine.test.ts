import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { useToastStore } from '@/components/ui/toast-store';
import { PlayerEngine, SongUnavailableError } from './player-engine';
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
  error: { code: number } | null = null;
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
const load = vi.fn((id: string) =>
  Promise.resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000 }),
);
const lookup = vi.fn((ids: string[]) => Promise.resolve(tracks.filter((track) => ids.includes(track.id))));
const listener = { began: vi.fn(), heard: vi.fn(), ended: vi.fn() };
const album = { kind: 'album', id: 'album', title: 'Album' } as const;
let audio: FakeAudio;
let engine: PlayerEngine;

const state = () => usePlayerStore.getState();
const queueIds = () => state().queue.map((entry) => entry.track.id);

/** Lets the pending load finish, then reports the audio as readable. */
async function settle() {
  await vi.waitFor(() => {
    expect(audio.src).not.toBeNull();
  });
  audio.dispatchEvent(new Event('loadedmetadata'));
}

beforeEach(() => {
  usePlayerStore.setState(initial, true);
  vi.clearAllMocks();
  useToastStore.setState({ toasts: [] });
  audio = new FakeAudio();
  engine = new PlayerEngine(audio as unknown as HTMLAudioElement);
  engine.connect({ loadStream: load, lookup, listener });
});

it('plays the chosen track and reports progress', async () => {
  engine.playTracks(tracks, 1, album);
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

it('restores a session paused, without loading audio until play is pressed', async () => {
  engine.playTracks(tracks, 1, album);
  await settle();
  engine.toggleShuffle();
  audio.report(84);
  const saved = engine.snapshot();
  const order = queueIds();
  if (!saved) throw new Error('nothing saved');
  engine.clear();
  load.mockClear();
  engine.restore(JSON.parse(JSON.stringify(saved)) as typeof saved);
  expect(load).not.toHaveBeenCalled();
  expect(state()).toMatchObject({ status: 'paused', positionMs: 84_000, index: 1, source: album });
  expect(queueIds()).toEqual(order);
  engine.play();
  await settle();
  expect(audio.currentTime).toBe(84);
  engine.toggleShuffle();
  expect(queueIds()).toEqual(['a', 'b', 'c', 'd']);
});

it('marks songs that are gone when a session comes back', async () => {
  lookup.mockResolvedValueOnce(tracks.slice(1));
  engine.restore({ tracks, originalOrder: null, index: 1, positionMs: 0, source: album, repeat: 'off' });
  await vi.waitFor(() => {
    expect(state().queue[0]?.track.available).toBe(false);
  });
  expect(state().queue[1]?.track.available).toBe(true);
});

it('ignores a slow answer for a track that was skipped', async () => {
  let answer: (() => void) | undefined;
  load.mockImplementationOnce(
    (id) =>
      new Promise((resolve) => {
        answer = () => {
          resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000 });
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

describe('when something goes wrong', () => {
  const message = () => useToastStore.getState().toasts.at(-1)?.message;
  const breakAudio = (code: number) => {
    audio.error = { code };
    audio.dispatchEvent(new Event('error'));
  };
  const flush = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function start(from = 0) {
    engine.playTracks(tracks, from);
    await flush();
    audio.dispatchEvent(new Event('loadedmetadata'));
  }

  it('continues at the same position with a new address when the old one has expired', async () => {
    await start();
    audio.report(40);
    load.mockResolvedValueOnce({ url: 'blob:new', expiresAt: Date.now() + 3_600_000 });
    breakAudio(2);
    expect(state().status).toBe('loading');
    await flush();
    audio.currentTime = 0;
    audio.dispatchEvent(new Event('loadedmetadata'));
    expect(audio.src).toBe('blob:new');
    expect(audio.currentTime).toBe(40);
    expect(state().status).toBe('playing');
  });

  it('fetches a new address before the old one expires, without touching the sound', async () => {
    load.mockResolvedValueOnce({ url: 'blob:short', expiresAt: Date.now() + 30_000 });
    await start();
    audio.report(1);
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(audio.src).toBe('blob:short');
    breakAudio(4);
    await flush();
    expect(audio.src).toBe('blob:a');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('gets a new address when play is pressed long after the pause', async () => {
    load.mockResolvedValueOnce({ url: 'blob:short', expiresAt: Date.now() + 120_000 });
    await start();
    audio.report(40);
    engine.pause();
    await flush(300_000);
    engine.play();
    await flush();
    audio.dispatchEvent(new Event('loadedmetadata'));
    expect(audio.src).toBe('blob:a');
    expect(audio.currentTime).toBe(40);
  });

  it('tries several times on a bad connection, then asks the listener', async () => {
    load.mockRejectedValue(new TypeError('network'));
    await start();
    await flush(2_000);
    expect(state()).toMatchObject({ status: 'loading', notice: 'slow' });
    await flush(15_000);
    expect(state()).toMatchObject({ status: 'paused', notice: null });
    expect(message()).toContain('Check your connection');
    load.mockImplementation((id) => Promise.resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000 }));
    engine.play();
    await flush();
    expect(audio.src).toBe('blob:a');
  });

  it('waits while offline and continues when the connection is back', async () => {
    await start();
    audio.report(20);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    breakAudio(2);
    await flush(60_000);
    expect(state()).toMatchObject({ status: 'loading', notice: 'offline', positionMs: 20_000 });
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(state()).toMatchObject({ status: 'playing', notice: null });
  });

  it('reconnects when the sound stalls for a long time', async () => {
    await start();
    load.mockClear();
    audio.dispatchEvent(new Event('waiting'));
    await flush(5_000);
    expect(state().notice).toBe('slow');
    await flush(16_000);
    expect(load).toHaveBeenCalledOnce();
  });

  it('skips songs that are gone, but not a whole queue of them', async () => {
    load.mockRejectedValueOnce(new SongUnavailableError());
    await start();
    expect(state()).toMatchObject({ index: 1, status: 'playing' });
    expect(message()).toContain('a can’t be played');
    load.mockRejectedValue(new SongUnavailableError());
    engine.playTracks(tracks);
    await flush();
    expect(state()).toMatchObject({ index: 2, status: 'paused' });
    load.mockImplementation((id) => Promise.resolve({ url: `blob:${id}`, expiresAt: Date.now() + 3_600_000 }));
  });

  it('skips a broken file after one more try', async () => {
    await start();
    breakAudio(4);
    await flush();
    expect(state().index).toBe(0);
    breakAudio(4);
    await flush();
    expect(state().index).toBe(1);
  });
});

it('reports the time that was heard, without jumps', async () => {
  engine.playTracks(tracks, 0, album);
  await settle();
  audio.currentTime = 0;
  audio.dispatchEvent(new Event('playing'));
  for (const second of [1, 2, 60, 61]) audio.report(second);
  const heard = listener.heard.mock.calls.reduce((sum, [ms]) => sum + (ms as number), 0);
  expect(heard).toBe(3_000);
  expect(listener.began).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'a' }), album);
  engine.next();
  expect(listener.ended).toHaveBeenLastCalledWith('skipped');
  await settle();
  audio.dispatchEvent(new Event('ended'));
  expect(listener.ended).toHaveBeenLastCalledWith('completed');
});

it('forgets everything at logout', async () => {
  engine.playTracks(tracks, 0);
  await settle();
  engine.clear();
  expect(state()).toMatchObject({ queue: [], status: 'idle', positionMs: 0, source: null });
  expect(audio.src).toBeNull();
  expect(listener.ended).toHaveBeenLastCalledWith('stopped');
});

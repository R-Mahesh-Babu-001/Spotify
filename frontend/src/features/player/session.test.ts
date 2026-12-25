import { afterEach, beforeEach, expect, it } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { player } from './player-engine';
import { usePlayerStore } from './player-store';
import { forgetPlayer, rememberPlayer } from './session';

const track = (id: string): TrackSummary => ({
  id, title: id, artists: [], album: null, durationMs: 200_000, explicit: false, available: true, artwork: null,
});
const state = () => usePlayerStore.getState();
const album = { kind: 'album', id: '1', title: 'Album' } as const;
let stop: () => void;

beforeEach(() => {
  localStorage.clear();
  player.restore({
    tracks: ['a', 'b', 'c'].map(track), originalOrder: null, index: 1, positionMs: 42_000, source: album, repeat: 'all',
  });
  stop = rememberPlayer('u1');
  window.dispatchEvent(new Event('pagehide'));
});

afterEach(() => {
  stop();
  player.clear();
});

function reopenAs(userId: string) {
  stop();
  player.clear();
  stop = rememberPlayer(userId);
}

it('brings back the song, position and queue, paused', () => {
  reopenAs('u1');
  expect(state()).toMatchObject({ index: 1, positionMs: 42_000, status: 'paused', repeat: 'all', source: album });
  expect(state().queue.map((entry) => entry.track.id)).toEqual(['a', 'b', 'c']);
});

it('does not show it to somebody else, and forgets it at logout', () => {
  reopenAs('u2');
  expect(state().queue).toEqual([]);
  reopenAs('u1');
  forgetPlayer();
  reopenAs('u1');
  expect(state().queue).toEqual([]);
});

it('survives nonsense in storage', () => {
  localStorage.setItem('lowtide-player', '{"userId":"u1"}');
  reopenAs('u1');
  expect(state().queue).toEqual([]);
});

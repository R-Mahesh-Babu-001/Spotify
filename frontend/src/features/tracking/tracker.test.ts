import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { deviceType, type EventsBody, type SendResult, Tracker } from './tracker';

const track = (id: string, durationMs = 180_000): TrackSummary => ({
  id, title: id, artists: [], album: null, durationMs, explicit: false, available: true, artwork: null,
});
const source = { kind: 'album', id: '1', title: 'Album' } as const;

let sent: EventsBody[];
let answer: SendResult;
const make = () =>
  new Tracker((body) => {
    if (answer === 'sent') sent.push(body);
    return Promise.resolve(answer);
  });
let tracker: Tracker;
let visibility: DocumentVisibilityState;

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const plays = () => sent.flatMap((body) => body.plays);
const activeMs = () => sent.at(-1)?.app_session?.active_ms ?? 0;
function show(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  sent = [];
  answer = 'sent';
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  tracker = make();
  tracker.start('u1');
});

afterEach(async () => {
  await tracker.stop({ forget: true });
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('sends one listen under one ID, as soon as it counts and again at the end', async () => {
  tracker.began(track('a'), source);
  tracker.heard(29_000);
  await wait(0);
  expect(plays()).toEqual([]);
  tracker.heard(1_500);
  await wait(0);
  expect(plays()).toMatchObject([{ song_id: 'a', played_ms: 30_500, completed: false, source: 'album' }]);
  tracker.heard(10_000);
  tracker.ended('skipped');
  await wait(0);
  expect(plays().at(-1)).toMatchObject({ played_ms: 40_500, skipped: true, completed: false });
  expect(new Set(plays().map((play) => play.id)).size).toBe(1);
});

it('sends a short song after half of it, and nothing that was not heard', async () => {
  tracker.began(track('short', 20_000), null);
  tracker.heard(10_000);
  await wait(0);
  expect(plays()).toHaveLength(1);
  tracker.ended('completed');
  tracker.began(track('b'), null);
  tracker.ended('skipped');
  await wait(0);
  expect(plays().every((play) => play.song_id === 'short')).toBe(true);
});

it('keeps events while the server cannot be reached, with the same IDs', async () => {
  answer = 'failed';
  tracker.began(track('a'), null);
  tracker.heard(40_000);
  tracker.ended('completed');
  await wait(0);
  const reopened = make();
  reopened.start('u1');
  answer = 'sent';
  await reopened.flush();
  expect(plays()).toMatchObject([{ song_id: 'a', played_ms: 40_000, completed: true }]);
  await reopened.flush();
  expect(plays()).toHaveLength(1);
  await reopened.stop({ forget: true });
});

it('continues the same listen after a page refresh', async () => {
  tracker.began(track('a'), null);
  tracker.heard(12_000);
  window.dispatchEvent(new Event('pagehide'));
  const reopened = make();
  reopened.start('u1');
  reopened.began(track('a'), null);
  reopened.heard(20_000);
  await wait(0);
  expect(plays().map((play) => play.played_ms)).toEqual([12_000, 32_000]);
  expect(new Set(plays().map((play) => play.id)).size).toBe(1);
  await reopened.stop({ forget: true });
});

it('measures time every 30 seconds while the app is visible or music plays', async () => {
  await wait(60_000);
  expect(activeMs()).toBe(60_000);
  show('hidden');
  await wait(300_000);
  expect(activeMs()).toBe(60_000);
  tracker.setPlaying(true);
  await wait(30_000);
  expect(activeMs()).toBe(90_000);
  tracker.setPlaying(false);
  await wait(300_000);
  expect(activeMs()).toBe(90_000);
  expect(new Set(sent.map((body) => body.app_session?.id)).size).toBe(1);
});

it('starts a new visit after a long break', async () => {
  await wait(30_000);
  show('hidden');
  await wait(31 * 60_000);
  show('visible');
  await wait(30_000);
  expect(new Set(sent.map((body) => body.app_session?.id)).size).toBe(2);
  expect(activeMs()).toBe(30_000);
});

it('leaves nothing on the device after logging out, and never sends for somebody else', async () => {
  answer = 'failed';
  tracker.began(track('a'), null);
  tracker.heard(40_000);
  await tracker.stop({ forget: false });
  answer = 'sent';
  tracker.start('u2');
  await wait(0);
  expect(plays()).toEqual([]);
  await tracker.stop({ forget: true });
  expect(Object.keys(localStorage)).toEqual([]);
});

it.each([
  ['Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5, 'android'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5, 'ios'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'ios'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'web'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10, 'web'],
])('knows the device: %s', (agent, touchPoints, expected) => {
  expect(deviceType(agent, touchPoints)).toBe(expected);
});

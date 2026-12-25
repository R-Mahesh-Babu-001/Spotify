import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { useToastStore } from '@/components/ui/toast-store';
import { useDownloads } from '@/features/downloads/manager';
import { connectPlayer } from '@/features/player/connect';
import { player } from '@/features/player/player-engine';
import { usePlayerStore } from '@/features/player/player-store';
import { addRecentSearch, useRecentSearches } from '@/features/search/recent-searches';
import { tracker } from '@/features/tracking';
import { api, unwrap } from '@/lib/api/client';
import { endSession, onUserChange, startSession } from '@/lib/api/session';
import { createQueryClient } from '@/lib/query-client';

const login = (id: string) => ({
  access_token: `token-${id}`,
  token_type: 'bearer' as const,
  expires_in: 600,
  user: { id, email: `${id}@example.com`, display_name: id, role: 'user' as const },
});
const track = {
  id: 'song-of-ana',
  title: 'Low Tide',
  artists: [{ id: 'a', name: 'Nadia Vance' }],
  album: null,
  durationMs: 60_000,
  artwork: null,
  available: true,
  explicit: false,
  downloadable: true,
};
const client = createQueryClient();
let sent: { token: string | null; body: string }[];

beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn());
  onUserChange(() => {
    client.clear();
  });
  connectPlayer();
});
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  sent = [];
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(input, location.origin), init);
    if (request.url.endsWith('/events')) {
      sent.push({ token: request.headers.get('authorization'), body: await request.text() });
      return new Response(null, { status: 503 }); // So that the plays stay on the device.
    }
    return Response.json([]);
  });
});
afterEach(() => {
  endSession();
  vi.unstubAllGlobals();
});

async function openAppAs(id: string) {
  startSession(login(id));
  await vi.waitFor(() => {
    expect(useDownloads.getState().ready).toBe(true);
  });
  client.setQueryData(['likes', 'ids'], [track.id]);
  addRecentSearch({ kind: 'song', id: track.id, title: track.title, detail: '' });
  player.playTracks([track]);
  tracker.began(track, null);
  tracker.heard(5_000);
  tracker.ended('stopped');
  useToastStore.getState().show({ message: 'Song removed', action: { label: 'Undo', onClick: () => undefined } });
}

function expectNothingOnScreen() {
  expect(client.getQueryCache().getAll()).toEqual([]);
  expect(client.getMutationCache().getAll()).toEqual([]);
  expect(useRecentSearches.getState().items).toEqual([]);
  expect(usePlayerStore.getState().queue).toEqual([]);
  expect(useToastStore.getState().toasts).toEqual([]);
}
const stored = () => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]);

it('shows nothing of a person whose login ended', async () => {
  await openAppAs('ana');
  endSession();
  expectNothingOnScreen();
});

it('keeps nothing on the device once somebody else logs in', async () => {
  await openAppAs('ana');
  endSession();
  startSession(login('ben'));
  await vi.waitFor(() => {
    expect(stored()).not.toMatch(/ana|Low Tide/);
  });
  expectNothingOnScreen();
});

it('gives the same person their things back', async () => {
  await openAppAs('ana');
  endSession();
  startSession(login('ana'));
  expect(useRecentSearches.getState().items).toHaveLength(1);
  await vi.waitFor(() => {
    expect(usePlayerStore.getState().queue).toHaveLength(1);
  });
});

it('separates two people even when the login changes in another tab', async () => {
  await openAppAs('ana');
  sent = [];
  startSession(login('ben'));
  expectNothingOnScreen();
  await tracker.flush();
  const asBen = sent.filter(({ token }) => token === 'Bearer token-ben');
  expect(asBen.map(({ body }) => body).join()).not.toContain(track.id);
  await vi.waitFor(() => {
    expect(stored()).not.toMatch(/ana|Low Tide/);
  });
});

it('never repeats a request of one person with the login of another', async () => {
  startSession(login('ana'));
  const likes: (string | null)[] = [];
  vi.stubGlobal('fetch', (input: string | Request) => {
    if (!(input instanceof Request)) {
      return Promise.resolve(input.endsWith('/refresh') ? Response.json(login('ben')) : new Response(null, { status: 503 }));
    }
    if (input.method === 'PUT') likes.push(input.headers.get('authorization'));
    return Promise.resolve(Response.json({ code: 'session_ended' }, { status: 401 }));
  });
  await expect(
    unwrap(api.PUT('/api/v1/likes/{song_id}', { params: { path: { song_id: track.id } } })),
  ).rejects.toThrow();
  expect(likes).toEqual(['Bearer token-ana']);
});

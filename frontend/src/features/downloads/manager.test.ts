import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { useToastStore } from '@/components/ui/toast-store';
import { deleteAll, listSongs } from './files';
import { DownloadManager, type DownloadServices, NotAllowedError, usedBytes, useDownloads } from './manager';

const song = (id: string, changes: Partial<TrackSummary> = {}): TrackSummary => ({
  id,
  title: id,
  artists: [],
  album: null,
  durationMs: 200_000,
  explicit: false,
  available: true,
  downloadable: true,
  artwork: null,
  ...changes,
});

const SIZE = 1000;
let services: DownloadServices;
let manager: DownloadManager;
const items = () => useDownloads.getState().items;
const statuses = () => Object.fromEntries(Object.entries(items()).map(([id, item]) => [id, item.status]));
const toasts = () => useToastStore.getState().toasts.map(({ message }) => message);
const settled = () =>
  vi.waitFor(() => {
    expect(Object.values(items()).every(({ status }) => status === 'saved')).toBe(true);
  });

beforeEach(async () => {
  let made = 0;
  URL.createObjectURL = () => `blob:${String(made++)}`;
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(new Uint8Array(SIZE), { headers: { 'content-type': 'audio/mp4' } }))),
  );
  useToastStore.setState({ toasts: [] });
  localStorage.clear();
  await deleteAll();
  services = {
    link: vi.fn((id: string) => Promise.resolve({ url: `https://storage.test/${id}`, bytes: SIZE })),
    lookup: vi.fn((ids: string[]) => Promise.resolve(ids.map((id) => song(id)))),
  };
  manager = new DownloadManager(services);
  manager.setLimit(250_000_000);
  await manager.open('me');
});
afterEach(() => {
  manager.close();
  vi.unstubAllGlobals();
});

it('saves songs that may be downloaded, and only those', async () => {
  manager.download([song('a'), song('no', { downloadable: false }), song('gone', { available: false }), song('b')]);
  await settled();
  expect(statuses()).toEqual({ a: 'saved', b: 'saved' });
  expect(usedBytes(useDownloads.getState())).toBe(2 * SIZE);
  expect(await manager.audio('a')).toMatch(/^blob:/);
  expect(await manager.audio('no')).toBeNull();
});

it('respects the server when it refuses a download', async () => {
  services.link = () => Promise.reject(new NotAllowedError());
  manager.download([song('a')]);
  await settled();
  expect(items()).toEqual({});
  expect(toasts()).toEqual(['a can’t be downloaded.']);
});

it('stops at the limit, and keeps what was saved before', async () => {
  manager.download([song('a')]);
  await settled();
  manager.setLimit(SIZE * 1.5);
  manager.download([song('b'), song('c')]);
  await settled();
  expect(statuses()).toEqual({ a: 'saved' });
  expect(toasts()[0]).toMatch(/for downloads is full/);
});

it('drops a file that did not arrive whole', async () => {
  services.link = (id) => Promise.resolve({ url: id, bytes: SIZE * 2 });
  manager.download([song('a')]);
  await settled();
  expect(items()).toEqual({});
  expect(await listSongs('me')).toEqual([]);
});

it('comes back after a restart, and removes with undo', async () => {
  manager.download([song('a'), song('b')]);
  await settled();
  await manager.open('me');
  expect(Object.keys(items()).sort()).toEqual(['a', 'b']);
  const undo = await manager.remove(['a']);
  expect(Object.keys(items())).toEqual(['b']);
  expect(await listSongs('me')).toHaveLength(1);
  undo();
  await vi.waitFor(() => {
    expect(items().a?.status).toBe('saved');
  });
  expect(await listSongs('me')).toHaveLength(2);
});

it('deletes songs that were taken away or may no longer be kept', async () => {
  manager.download([song('a'), song('b'), song('c')]);
  await settled();
  services.lookup = () => Promise.resolve([song('a'), song('b', { downloadable: false })]);
  await manager.check();
  expect(Object.keys(items())).toEqual(['a']);
  expect(await listSongs('me')).toHaveLength(1);
});

it('keeps everything when the check fails, for example offline', async () => {
  manager.download([song('a')]);
  await settled();
  services.lookup = () => Promise.reject(new TypeError('offline'));
  await manager.check();
  expect(Object.keys(items())).toEqual(['a']);
});

it('never shows somebody else’s downloads, and forgets all at logout', async () => {
  manager.download([song('a')]);
  await settled();
  await manager.open('other');
  expect(items()).toEqual({});
  expect(await listSongs('me')).toEqual([]);
  manager.download([song('b')]);
  await settled();
  await manager.forget();
  expect(await listSongs('other')).toEqual([]);
});

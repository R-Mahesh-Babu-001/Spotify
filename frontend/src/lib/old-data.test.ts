import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { listSongs, saveSong, songKey } from '@/features/downloads/files';
import { clearOldData } from './old-data';

const removed = vi.fn<(name: string) => Promise<boolean>>(() => Promise.resolve(true));

beforeEach(() => {
  localStorage.clear();
  removed.mockClear();
  vi.stubGlobal('caches', {
    keys: () => Promise.resolve(['workbox-precache-v2-app', 'lowtide-assets']),
    delete: removed,
  });
});

it('empties an older install once, and keeps choices about the device', async () => {
  localStorage.setItem('lowtide-player', '{}');
  localStorage.setItem('lowtide-user', 'me');
  localStorage.setItem('lowtide-searches:me', '[]');
  localStorage.setItem('lowtide-volume', '0.4');
  localStorage.setItem('somebody-else', '1');
  const track = {
    id: 'old', title: 'Old', artists: [], album: null, durationMs: 1, explicit: false, available: true, artwork: null,
  }; // prettier-ignore
  await saveSong(
    { key: songKey('me', 'old'), userId: 'me', track, cover: null, bytes: 1, savedAt: 1 },
    new Blob(['audio']),
  );

  await clearOldData();
  expect(Object.keys(localStorage).sort()).toEqual(['lowtide-data', 'lowtide-volume', 'somebody-else']);
  expect(await listSongs('me')).toEqual([]);
  expect(removed.mock.calls).toEqual([['lowtide-assets']]);

  localStorage.setItem('lowtide-player', 'new');
  await clearOldData();
  expect(localStorage.getItem('lowtide-player')).toBe('new');
});

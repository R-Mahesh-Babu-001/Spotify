import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { TrackSummary } from '@/components/music/types';

/** Songs kept on this device, under their ID and the person who saved them. */
export type SavedSong = {
  key: string;
  userId: string;
  /** Without artwork links: those expire. The cover is kept as a file. */
  track: TrackSummary;
  cover: Blob | null;
  bytes: number;
  savedAt: number;
};

interface Schema extends DBSchema {
  songs: { key: string; value: SavedSong; indexes: { user: string } };
  /** Apart from the details, so that showing the list never reads audio. */
  audio: { key: string; value: Blob };
}

let database: Promise<IDBPDatabase<Schema>> | null = null;

function open() {
  database ??= openDB<Schema>('lowtide-downloads', 1, {
    upgrade(db) {
      db.createObjectStore('songs', { keyPath: 'key' }).createIndex('user', 'userId');
      db.createObjectStore('audio');
    },
    terminated() {
      database = null;
    },
  }).catch((error: unknown) => {
    database = null; // For example private browsing. The next call may work.
    throw error;
  });
  return database;
}

export const songKey = (userId: string, songId: string) => `${userId}/${songId}`;

export async function listSongs(userId: string): Promise<SavedSong[]> {
  return (await open()).getAllFromIndex('songs', 'user', userId);
}

export async function readAudio(key: string): Promise<Blob | undefined> {
  return (await open()).get('audio', key);
}

/** Both or neither: a song without audio, or the reverse, can never be left behind. */
export async function saveSong(song: SavedSong, audio: Blob): Promise<void> {
  const change = (await open()).transaction(['songs', 'audio'], 'readwrite');
  await Promise.all([change.objectStore('songs').put(song), change.objectStore('audio').put(audio, song.key), change.done]);
}

export async function deleteSongs(keys: readonly string[]): Promise<void> {
  const change = (await open()).transaction(['songs', 'audio'], 'readwrite');
  await Promise.all([
    ...keys.flatMap((key) => [change.objectStore('songs').delete(key), change.objectStore('audio').delete(key)]),
    change.done,
  ]);
}

/** Everything, or everything that belongs to somebody else. */
export async function deleteAll(exceptUserId?: string): Promise<void> {
  const db = await open();
  const all = await db.getAll('songs');
  await deleteSongs(all.filter(({ userId }) => userId !== exceptUserId).map(({ key }) => key));
}

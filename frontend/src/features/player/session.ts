import { player, type SavedQueue } from './player-engine';
import { type PlayerState, usePlayerStore } from './player-store';

const QUEUE_KEY = 'lowtide-player';
const VOLUME_KEY = 'lowtide-volume';
const SAVE_POSITION_EVERY_MS = 5_000;
const REFRESH_TRACKS_EVERY_MS = 45 * 60_000;
const MAX_SAVED = 500;

type Saved = SavedQueue & { userId: string };

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked. Playing still works.
  }
}

function save(userId: string): void {
  const queue = player.snapshot();
  // Very long queues are not saved, so storage never fills up.
  if (queue && queue.tracks.length <= MAX_SAVED) write(QUEUE_KEY, { ...queue, userId } satisfies Saved);
  else localStorage.removeItem(QUEUE_KEY);
}

/** Brings back the last song, position and queue, and keeps saving them. Returns a stop function. */
export function rememberPlayer(userId: string): () => void {
  const volume = read(VOLUME_KEY);
  if (typeof volume === 'number' && volume >= 0 && volume <= 1) player.setVolume(volume);

  const saved = read(QUEUE_KEY) as Saved | null;
  if (saved?.userId === userId) {
    try {
      player.restore(saved);
    } catch {
      // Saved by an older version of the app.
      localStorage.removeItem(QUEUE_KEY);
    }
  } else if (saved) {
    localStorage.removeItem(QUEUE_KEY); // It belongs to somebody else.
  }

  let savedAt = 0;
  const watched = ['queue', 'index', 'source', 'shuffle', 'repeat', 'status'] as const satisfies (keyof PlayerState)[];
  const unsubscribe = usePlayerStore.subscribe((state, before) => {
    if (state.volume !== before.volume) write(VOLUME_KEY, state.volume);
    const changed = watched.some((name) => state[name] !== before[name]);
    if (!changed && Date.now() - savedAt < SAVE_POSITION_EVERY_MS) return;
    savedAt = Date.now();
    save(userId);
  });
  const leave = () => {
    save(userId);
  };
  window.addEventListener('pagehide', leave);
  const timer = setInterval(() => void player.refreshTracks(), REFRESH_TRACKS_EVERY_MS);

  return () => {
    unsubscribe();
    window.removeEventListener('pagehide', leave);
    clearInterval(timer);
  };
}

export function forgetPlayer(): void {
  player.clear();
  localStorage.removeItem(QUEUE_KEY);
}

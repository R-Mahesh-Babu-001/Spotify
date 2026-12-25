import { create } from 'zustand';
import type { TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import { formatBytes } from '@/lib/format';
import { deleteAll, deleteSongs, listSongs, readAudio, type SavedSong, saveSong, songKey } from './files';

export type Download = {
  track: TrackSummary;
  status: 'waiting' | 'loading' | 'saved';
  /** 0 to 100 */
  progress: number;
  bytes: number;
};

type State = {
  /** False until the list was read from the device. */
  ready: boolean;
  items: Readonly<Record<string, Download>>;
  limitBytes: number;
};

const MB = 1_000_000;
export const LIMITS = [250 * MB, 500 * MB, 1000 * MB, 2000 * MB, 5000 * MB];
const LIMIT_KEY = 'lowtide-download-limit';
const STANDARD_LIMIT = 1000 * MB;

function savedLimit(): number {
  const saved = Number(localStorage.getItem(LIMIT_KEY));
  return LIMITS.includes(saved) ? saved : STANDARD_LIMIT;
}

/** Read with selectors. Only the manager writes here. */
export const useDownloads = create<State>()(() => ({ ready: false, items: {}, limitBytes: savedLimit() }));

export const usedBytes = ({ items }: State) =>
  Object.values(items).reduce((sum, { status, bytes }) => sum + (status === 'saved' ? bytes : 0), 0);

export class NotAllowedError extends Error {}

/** Songs that may no longer be kept are missing from the answer of `lookup`. */
export type DownloadServices = {
  link: (songId: string) => Promise<{ url: string; bytes: number }>;
  lookup: (songIds: string[]) => Promise<TrackSummary[]>;
};

/** Saves songs one after the other, and gives them to the player. */
export class DownloadManager {
  private userId: string | null = null;
  private running: { id: string; stop: AbortController } | null = null;
  /** Temporary addresses of files on this device. */
  private readonly addresses = new Map<string, string>();
  private readonly services: DownloadServices;

  constructor(services: DownloadServices) {
    this.services = services;
    window.addEventListener('online', () => void this.work());
  }

  /** Shows the songs of this person. Songs of anybody else on this device are deleted. */
  async open(userId: string): Promise<void> {
    this.close();
    this.userId = userId;
    let saved: SavedSong[] = [];
    try {
      await deleteAll(userId);
      saved = await listSongs(userId);
    } catch {
      // Storage is blocked, for example in a private window. The app works without downloads.
    }
    if (this.userId !== userId) return;
    const items = Object.fromEntries(
      saved
        .sort((a, b) => b.savedAt - a.savedAt)
        .map((song): [string, Download] => [song.track.id, this.toItem(song)]),
    );
    useDownloads.setState({ ready: true, items });
  }

  /** Hides everything, without deleting. */
  close(): void {
    this.userId = null;
    this.running?.stop.abort();
    this.running = null;
    for (const address of this.addresses.values()) URL.revokeObjectURL(address);
    this.addresses.clear();
    useDownloads.setState({ ready: false, items: {} });
  }

  /** For logging out. Throws when something could not be deleted. */
  async forget(): Promise<void> {
    this.close();
    await deleteAll();
    localStorage.removeItem(LIMIT_KEY);
    useDownloads.setState({ limitBytes: STANDARD_LIMIT });
  }

  /** Deletes songs that were taken away or may not be downloaded any more, and updates the rest. */
  async check(): Promise<void> {
    const { userId } = this;
    const ids = this.saved();
    if (!userId || ids.length === 0) return;
    const allowed = new Map<string, TrackSummary>();
    try {
      for (let at = 0; at < ids.length; at += 500) {
        const found = await this.services.lookup(ids.slice(at, at + 500));
        for (const track of found) if (track.downloadable) allowed.set(track.id, track);
      }
    } catch {
      return; // Checked again next time.
    }
    if (this.userId !== userId) return;
    const gone = ids.filter((id) => !allowed.has(id));
    if (gone.length === 0) return;
    await deleteSongs(gone.map((id) => songKey(userId, id)));
    this.drop(gone);
    showToast({
      message: gone.length === 1 ? '1 download is no longer available' : `${String(gone.length)} downloads are no longer available`,
    });
  }

  download(tracks: readonly TrackSummary[]): void {
    const { items } = useDownloads.getState();
    const added = tracks.filter((track) => track.downloadable && track.available && !items[track.id]);
    if (!this.userId || added.length === 0) return;
    // Asks the browser not to clean up our files when the device is short of space.
    if ('storage' in navigator) void navigator.storage.persist().catch(() => false);
    const waiting = added.map((track): [string, Download] => [track.id, { track, status: 'waiting', progress: 0, bytes: 0 }]);
    useDownloads.setState({ items: { ...items, ...Object.fromEntries(waiting) } });
    void this.work();
  }

  /** Stops and deletes. Returns a function that puts back what was saved. */
  async remove(ids: readonly string[]): Promise<() => void> {
    const { userId } = this;
    if (!userId) return () => undefined;
    const keys = new Set(ids.map((id) => songKey(userId, id)));
    const songs = (await listSongs(userId)).filter(({ key }) => keys.has(key));
    const kept = await Promise.all(songs.map(async (song) => ({ song, audio: await readAudio(song.key) })));
    if (this.running && ids.includes(this.running.id)) this.running.stop.abort();
    await deleteSongs([...keys]);
    this.drop(ids);
    return () => {
      void Promise.all(
        kept.map(async ({ song, audio }) => {
          if (!audio || this.userId !== userId) return;
          await saveSong(song, audio);
          this.put(song.track.id, this.toItem(song));
        }),
      ).catch(() => showToast({ tone: 'error', message: 'Couldn’t put the downloads back.' }));
    };
  }

  setLimit(limitBytes: number): void {
    localStorage.setItem(LIMIT_KEY, String(limitBytes));
    useDownloads.setState({ limitBytes });
  }

  /** The address of a saved song, or null when it is not on this device. */
  async audio(songId: string): Promise<string | null> {
    if (!this.userId || useDownloads.getState().items[songId]?.status !== 'saved') return null;
    const known = this.addresses.get(`audio/${songId}`);
    if (known) return known;
    const file = await readAudio(songKey(this.userId, songId)).catch(() => undefined);
    return file ? this.address(`audio/${songId}`, file) : null;
  }

  private saved(): string[] {
    const { items } = useDownloads.getState();
    return Object.keys(items).filter((id) => items[id]?.status === 'saved');
  }

  private address(name: string, file: Blob): string {
    const address = URL.createObjectURL(file);
    this.addresses.set(name, address);
    return address;
  }

  private toItem({ track, cover, bytes }: SavedSong): Download {
    const artwork = cover ? { src: this.address(`cover/${track.id}`, cover) } : null;
    return { track: { ...track, artwork }, status: 'saved', progress: 100, bytes };
  }

  private put(id: string, item: Download): void {
    useDownloads.setState(({ items }) => ({ items: { ...items, [id]: item } }));
  }

  private drop(ids: readonly string[]): void {
    for (const name of ids.flatMap((id) => [`audio/${id}`, `cover/${id}`])) {
      const address = this.addresses.get(name);
      if (address) URL.revokeObjectURL(address);
      this.addresses.delete(name);
    }
    useDownloads.setState(({ items }) => ({
      items: Object.fromEntries(Object.entries(items).filter(([id]) => !ids.includes(id))),
    }));
  }

  /** Takes the next song that is waiting, until none is left. */
  private async work(): Promise<void> {
    while (!this.running && this.userId && navigator.onLine) {
      const next = Object.values(useDownloads.getState().items).find(({ status }) => status === 'waiting');
      if (!next) return;
      const { id } = next.track;
      const job = { id, stop: new AbortController() };
      this.running = job;
      try {
        await this.fetchSong(this.userId, next.track, job.stop.signal);
      } catch (error) {
        if (!job.stop.signal.aborted) this.explain(next.track, error);
      } finally {
        if (this.running === job) this.running = null;
      }
    }
  }

  private async fetchSong(userId: string, track: TrackSummary, signal: AbortSignal): Promise<void> {
    this.put(track.id, { track, status: 'loading', progress: 0, bytes: 0 });
    const link = await this.services.link(track.id);
    signal.throwIfAborted();
    const state = useDownloads.getState();
    if (usedBytes(state) + link.bytes > state.limitBytes) throw new LimitError();
    const { quota, usage } = 'storage' in navigator ? await navigator.storage.estimate() : {};
    if (quota !== undefined && link.bytes > quota - (usage ?? 0)) throw new DeviceFullError();

    const [audio, cover] = await Promise.all([
      this.fetchFile(link.url, signal, link.bytes, (progress) => {
        this.put(track.id, { track, status: 'loading', progress, bytes: 0 });
      }),
      // Without its cover a song is still worth keeping.
      track.artwork ? this.fetchFile(track.artwork.src, signal).catch(() => null) : null,
    ]);
    signal.throwIfAborted();
    const song: SavedSong = {
      key: songKey(userId, track.id),
      userId,
      track: { ...track, artwork: null },
      cover,
      bytes: audio.size + (cover?.size ?? 0),
      savedAt: Date.now(),
    };
    await saveSong(song, audio);
    if (signal.aborted) await deleteSongs([song.key]);
    else this.put(track.id, this.toItem(song));
  }

  private async fetchFile(
    url: string,
    signal: AbortSignal,
    size = 0,
    onProgress?: (percent: number) => void,
  ): Promise<Blob> {
    // Not from the cache: a picture that a page showed is stored there without permission to read it.
    const response = await fetch(url, { signal, cache: 'no-store', credentials: 'omit' });
    if (!response.ok || !response.body) throw new Error(`Storage answered ${String(response.status)}`);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    let shown = 0;
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      parts.push(part.value);
      received += part.value.length;
      const percent = size ? Math.min(99, Math.round((received / size) * 100)) : 0;
      if (percent >= shown + 5) {
        shown = percent;
        onProgress?.(percent);
      }
    }
    if (size && received !== size) throw new Error('The file is not complete.');
    return new Blob(parts, { type: response.headers.get('content-type') ?? 'audio/mp4' });
  }

  private explain(track: TrackSummary, error: unknown): void {
    const full = error instanceof DOMException && error.name === 'QuotaExceededError';
    if (error instanceof LimitError || error instanceof DeviceFullError || full) {
      // The others would fail too.
      this.drop(this.unfinished());
      const limit = formatBytes(useDownloads.getState().limitBytes);
      showToast({
        tone: 'error',
        message:
          error instanceof LimitError
            ? `Your ${limit} for downloads is full. Remove some, or choose a higher limit in Downloads.`
            : 'This device is out of space. Remove some downloads or other files.',
      });
      return;
    }
    if (!navigator.onLine) {
      this.put(track.id, { track, status: 'waiting', progress: 0, bytes: 0 });
      return; // Continues with the "online" event.
    }
    this.drop([track.id]);
    if (error instanceof NotAllowedError) {
      showToast({ tone: 'error', message: `${track.title} can’t be downloaded.` });
      return;
    }
    showToast({
      tone: 'error',
      message: `Couldn’t download ${track.title}.`,
      action: {
        label: 'Try again',
        onClick: () => {
          this.download([track]);
        },
      },
    });
  }

  private unfinished(): string[] {
    const { items } = useDownloads.getState();
    return Object.keys(items).filter((id) => items[id]?.status !== 'saved');
  }
}

class LimitError extends Error {}
class DeviceFullError extends Error {}

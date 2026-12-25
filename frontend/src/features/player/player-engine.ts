import { artistNames, type TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import {
  type PlayerState,
  type PlaySource,
  type QueueEntry,
  type RepeatMode,
  selectTrack,
  type StreamLink,
  usePlayerStore,
} from './player-store';

/** Thrown by `loadStream` when a song is gone for good, so trying again is pointless. */
export class SongUnavailableError extends Error {}

export type EngineServices = {
  loadStream: (trackId: string) => Promise<StreamLink>;
  /** Fresh details of these songs. Songs that no longer exist are left out. */
  lookup: (trackIds: string[]) => Promise<TrackSummary[]>;
  listener: ListenObserver;
};

/** Hears about real listening: time that was played, not time that passed. */
export type ListenObserver = {
  began: (track: TrackSummary, source: PlaySource | null) => void;
  heard: (ms: number) => void;
  ended: (how: 'completed' | 'skipped' | 'stopped') => void;
};

export type SavedQueue = {
  tracks: readonly TrackSummary[];
  /** Positions in `tracks` before shuffling, or null when shuffle is off. */
  originalOrder: readonly number[] | null;
  index: number;
  positionMs: number;
  source: PlaySource | null;
  repeat: RepeatMode;
};

const RESTART_AFTER_MS = 3_000;
const RETRY_DELAYS_MS = [0, 1_000, 3_000, 8_000];
const SLOW_AFTER_MS = 5_000;
const STALLED_AFTER_MS = 20_000;
/** A link this close to its end is replaced before it is needed. */
const RENEW_BEFORE_MS = 60_000;
const PREPARE_NEXT_BEFORE_MS = 25_000;
const MAX_SKIPS_IN_A_ROW = 3;
/** More than this between two reports is a jump, not listening. */
const MAX_STEP_S = 3;

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const [a, b] = [copy[i], copy[j]];
    if (a !== undefined && b !== undefined) [copy[i], copy[j]] = [b, a];
  }
  return copy;
}

/** Owns the app's single audio element. It lives outside React, so navigation never stops it. */
export class PlayerEngine {
  private services: EngineServices | null = null;
  private nextEntry = 1;
  /** Increases with every load, so a slow answer for an earlier track is ignored. */
  private loadId = 0;
  private wantsToPlay = false;
  private startAtMs = 0;
  /** False from the start of a load until the new audio is readable. */
  private ready = false;
  /** Original order, kept while shuffle is on. */
  private unshuffled: readonly QueueEntry[] | null = null;

  private link: (StreamLink & { trackId: string }) | null = null;
  /** Links fetched ahead: for the next song, or to replace one that is about to expire. */
  private readonly prepared = new Map<string, StreamLink>();
  private readonly preparing = new Set<string>();

  private retries = 0;
  private skipsInARow = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  private stallTimer: ReturnType<typeof setTimeout> | undefined;

  private listening = false;
  private lastHeardAt: number | null = null;

  private readonly audio: HTMLAudioElement;

  constructor(audio: HTMLAudioElement) {
    this.audio = audio;
    const { set } = this;
    audio.preload = 'auto';
    audio.volume = usePlayerStore.getState().volume;
    audio.addEventListener('timeupdate', () => {
      // The old track can still report its position after a new one was chosen.
      if (!this.ready || audio.seeking) return;
      set({ positionMs: audio.currentTime * 1000 });
      this.measure();
      this.prepareAhead();
    });
    audio.addEventListener('seeking', () => {
      this.lastHeardAt = null;
    });
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration)) set({ durationMs: audio.duration * 1000 });
      if (this.startAtMs > 0) audio.currentTime = this.startAtMs / 1000;
      this.startAtMs = 0;
      this.ready = true;
      this.describePosition();
    });
    audio.addEventListener('seeked', () => {
      this.describePosition();
    });
    audio.addEventListener('playing', () => {
      this.stopWaiting();
      set({ status: 'playing', notice: null });
      this.describePosition();
      const state = usePlayerStore.getState();
      const track = selectTrack(state);
      if (!this.listening && track) {
        this.listening = true;
        this.services?.listener.began(track, state.source);
      }
      this.lastHeardAt = audio.currentTime;
    });
    audio.addEventListener('waiting', () => {
      if (!this.wantsToPlay) return;
      set({ status: 'loading' });
      this.expectSound();
    });
    audio.addEventListener('pause', () => {
      if (!audio.ended && usePlayerStore.getState().status === 'playing') {
        this.wantsToPlay = false;
        set({ status: 'paused' });
      }
    });
    audio.addEventListener('ended', () => {
      this.handleEnded();
    });
    audio.addEventListener('error', () => {
      if (audio.getAttribute('src')) this.handleAudioError();
    });
    window.addEventListener('online', () => {
      if (usePlayerStore.getState().notice === 'offline') this.reconnect();
    });
    this.registerMediaKeys();
  }

  /** Set once at startup. */
  connect(services: EngineServices): void {
    this.services = services;
  }

  /** Replaces the queue and plays. */
  playTracks(tracks: readonly TrackSummary[], startIndex = 0, source: PlaySource | null = null): void {
    this.finishListening('skipped');
    this.skipsInARow = 0;
    this.setQueue(tracks, startIndex, source);
    void this.load(true);
  }

  /** Puts the last session back. Audio is loaded only when the listener presses play. */
  restore({ tracks, originalOrder, index, positionMs, source, repeat }: SavedQueue): void {
    if (usePlayerStore.getState().queue.length > 0 || !tracks[index]) return;
    const queue = tracks.map((track) => this.entry(track));
    this.unshuffled = originalOrder
      ? originalOrder.flatMap((at) => queue[at] ?? [])
      : null;
    this.set({
      queue,
      index,
      source,
      repeat,
      shuffle: originalOrder !== null,
      status: 'paused',
      positionMs,
      durationMs: tracks[index].durationMs,
    });
    this.describeToSystem(tracks[index]);
    void this.refreshTracks();
  }

  /** What `restore` needs to continue later. */
  snapshot(): SavedQueue | null {
    const { queue, index, positionMs, source, repeat, shuffle } = usePlayerStore.getState();
    if (queue.length === 0) return null;
    return {
      tracks: queue.map((entry) => entry.track),
      originalOrder: shuffle
        ? (this.unshuffled ?? []).map((entry) => queue.indexOf(entry)).filter((at) => at >= 0)
        : null,
      index,
      positionMs,
      source,
      repeat,
    };
  }

  /** Gets new details for the queue: titles can change, and links to artwork expire. */
  async refreshTracks(): Promise<void> {
    const ids = [...new Set(usePlayerStore.getState().queue.map((entry) => entry.track.id))];
    if (!this.services || ids.length === 0) return;
    let found: Map<string, TrackSummary>;
    try {
      const tracks = await this.services.lookup(ids);
      found = new Map(tracks.map((track) => [track.id, track]));
    } catch {
      return; // Offline. What we have is good enough.
    }
    const asked = new Set(ids);
    const replaced = new Map<QueueEntry, QueueEntry>();
    const { queue } = usePlayerStore.getState();
    const fresh = queue.map((entry) => {
      if (!asked.has(entry.track.id)) return entry;
      const track = found.get(entry.track.id) ?? { ...entry.track, available: false };
      const next = { ...entry, track };
      replaced.set(entry, next);
      return next;
    });
    this.unshuffled = this.unshuffled?.map((entry) => replaced.get(entry) ?? entry) ?? null;
    this.set({ queue: fresh });
  }

  toggle = (): void => {
    const { status } = usePlayerStore.getState();
    if (status === 'playing' || status === 'loading') this.pause();
    else this.play();
  };

  play(): void {
    if (!selectTrack(usePlayerStore.getState())) return;
    this.wantsToPlay = true;
    this.retries = 0;
    if (this.audio.getAttribute('src') && !this.hasExpired()) this.startAudio();
    else void this.attach(usePlayerStore.getState().positionMs);
  }

  /** Stops and forgets everything, for example at logout. */
  clear(): void {
    this.finishListening('stopped');
    this.loadId++;
    this.wantsToPlay = false;
    this.ready = false;
    this.unshuffled = null;
    this.link = null;
    this.prepared.clear();
    this.stopWaiting();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.set({
      queue: [],
      index: 0,
      source: null,
      status: 'idle',
      positionMs: 0,
      durationMs: 0,
      notice: null,
      shuffle: false,
      repeat: 'off',
    });
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  }

  pause(): void {
    this.wantsToPlay = false;
    this.stopWaiting();
    this.audio.pause();
    if (selectTrack(usePlayerStore.getState())) this.set({ status: 'paused', notice: null });
    this.lastHeardAt = null;
  }

  seek = (positionMs: number): void => {
    const { durationMs } = usePlayerStore.getState();
    const target = Math.min(Math.max(0, positionMs), durationMs);
    this.set({ positionMs: target });
    if (this.ready) this.audio.currentTime = target / 1000;
    else this.startAtMs = target;
  };

  next = (): void => {
    const { queue, index, repeat } = usePlayerStore.getState();
    this.skipsInARow = 0;
    if (index + 1 < queue.length) this.jumpTo(index + 1);
    else if (repeat !== 'off' && queue.length > 0) this.jumpTo(0);
  };

  previous = (): void => {
    const { index, positionMs } = usePlayerStore.getState();
    if (positionMs > RESTART_AFTER_MS || index === 0) this.seek(0);
    else this.jumpTo(index - 1);
  };

  playEntry(entryId: string): void {
    const index = usePlayerStore.getState().queue.findIndex((entry) => entry.entryId === entryId);
    if (index >= 0) this.jumpTo(index);
  }

  playNext(track: TrackSummary): void {
    this.insert(track, usePlayerStore.getState().index + 1);
  }

  addToQueue(track: TrackSummary): void {
    this.insert(track, usePlayerStore.getState().queue.length);
  }

  /** Returns a function that puts the entry back. */
  removeEntry(entryId: string): () => void {
    const { queue, index } = usePlayerStore.getState();
    const at = queue.findIndex((entry) => entry.entryId === entryId);
    const removed = queue[at];
    if (!removed || at === index) return () => undefined;
    this.set({
      queue: queue.filter((entry) => entry !== removed),
      index: at < index ? index - 1 : index,
    });
    return () => {
      const now = usePlayerStore.getState();
      const back = Math.min(at, now.queue.length);
      this.set({
        queue: now.queue.toSpliced(back, 0, removed),
        index: back <= now.index ? now.index + 1 : now.index,
      });
    };
  }

  moveEntry(entryId: string, overEntryId: string): void {
    const { queue, index } = usePlayerStore.getState();
    const from = queue.findIndex((entry) => entry.entryId === entryId);
    const to = queue.findIndex((entry) => entry.entryId === overEntryId);
    const moved = queue[from];
    const current = queue[index];
    if (!moved || !current || to < 0) return;
    const reordered = queue.toSpliced(from, 1).toSpliced(to, 0, moved);
    this.set({ queue: reordered, index: reordered.indexOf(current) });
  }

  /** Empties everything after the current song. Returns a function that puts it back. */
  clearUpcoming(): () => void {
    const { queue, index } = usePlayerStore.getState();
    const removed = queue.slice(index + 1);
    this.set({ queue: queue.slice(0, index + 1) });
    return () => {
      const now = usePlayerStore.getState();
      this.set({ queue: [...now.queue, ...removed] });
    };
  }

  setVolume = (volume: number): void => {
    this.audio.volume = volume;
    this.audio.muted = false;
    this.set({ volume, muted: false });
  };

  toggleMute = (): void => {
    const muted = !usePlayerStore.getState().muted;
    this.audio.muted = muted;
    this.set({ muted });
  };

  toggleShuffle = (): void => {
    const { shuffle, queue, index } = usePlayerStore.getState();
    const current = queue[index];
    if (!shuffle) {
      this.unshuffled = queue;
      this.set({
        shuffle: true,
        queue: [...queue.slice(0, index + 1), ...shuffled(queue.slice(index + 1))],
      });
      return;
    }
    // Entries added or removed since shuffling are respected.
    const original = this.unshuffled ?? [];
    const kept = original.filter((entry) => queue.includes(entry));
    const restored = [...kept, ...queue.filter((entry) => !original.includes(entry))];
    this.unshuffled = null;
    this.set({
      shuffle: false,
      queue: restored,
      index: current ? Math.max(0, restored.indexOf(current)) : 0,
    });
  };

  cycleRepeat = (): void => {
    const order = { off: 'all', all: 'one', one: 'off' } as const;
    this.set({ repeat: order[usePlayerStore.getState().repeat] });
  };

  private readonly set = (state: Partial<PlayerState>): void => {
    usePlayerStore.setState(state);
  };

  private entry(track: TrackSummary): QueueEntry {
    return { entryId: `entry-${String(this.nextEntry++)}`, track };
  }

  private setQueue(tracks: readonly TrackSummary[], startIndex: number, source: PlaySource | null): void {
    const chosen = tracks[startIndex];
    const playable = tracks.filter((track) => track.available || track === chosen);
    const queue = playable.map((track) => this.entry(track));
    const index = Math.max(0, chosen ? playable.indexOf(chosen) : 0);
    const { shuffle } = usePlayerStore.getState();
    this.unshuffled = shuffle ? queue : null;
    const first = queue[index];
    if (shuffle && first) {
      const rest = shuffled(queue.filter((entry) => entry !== first));
      this.set({ queue: [first, ...rest], index: 0, source });
    } else {
      this.set({ queue, index, source });
    }
  }

  private insert(track: TrackSummary, at: number): void {
    const { queue } = usePlayerStore.getState();
    if (queue.length === 0) {
      this.setQueue([track], 0, null);
      void this.load(false);
      return;
    }
    this.set({ queue: queue.toSpliced(at, 0, this.entry(track)) });
  }

  private jumpTo(index: number): void {
    this.finishListening('skipped');
    this.set({ index });
    void this.load(true);
  }

  private hasExpired(): boolean {
    return this.link !== null && Date.now() >= this.link.expiresAt;
  }

  /** Starts the current song of the queue from `startAtMs`. */
  private async load(autoplay: boolean, startAtMs = 0): Promise<void> {
    const track = selectTrack(usePlayerStore.getState());
    if (!track) return;
    this.wantsToPlay = autoplay;
    this.retries = 0;
    this.link = null;
    this.set({ positionMs: startAtMs, durationMs: track.durationMs });
    this.describeToSystem(track);
    await this.attach(startAtMs);
  }

  /** Gives the audio element an address for the current song, and continues at `startAtMs`. */
  private async attach(startAtMs: number): Promise<void> {
    const track = selectTrack(usePlayerStore.getState());
    if (!track || !this.services) return;
    const loadId = ++this.loadId;
    this.stopWaiting();
    this.ready = false;
    this.startAtMs = startAtMs;
    this.lastHeardAt = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.set({ status: this.wantsToPlay ? 'loading' : 'paused', positionMs: startAtMs, notice: null });
    if (this.wantsToPlay) this.expectSound();
    try {
      const link = this.takePrepared(track.id) ?? (await this.services.loadStream(track.id));
      if (loadId !== this.loadId) return;
      this.link = { ...link, trackId: track.id };
      this.audio.src = link.url;
      if (this.wantsToPlay) this.startAudio();
    } catch (error) {
      if (loadId !== this.loadId) return;
      if (error instanceof SongUnavailableError) this.skipBroken();
      else this.tryAgain();
    }
  }

  private takePrepared(trackId: string): StreamLink | null {
    const link = this.prepared.get(trackId);
    this.prepared.delete(trackId);
    return link && link.expiresAt - Date.now() > RENEW_BEFORE_MS / 2 ? link : null;
  }

  /**
   * Fetches links before they are needed, while the current one keeps playing. The audio element
   * gets the new link only when the old one fails, so there is no gap in the sound.
   */
  private prepareAhead(): void {
    const { queue, index, positionMs, durationMs } = usePlayerStore.getState();
    if (this.link && this.link.expiresAt - Date.now() < RENEW_BEFORE_MS) this.prepare(this.link.trackId);
    const next = queue[index + 1]?.track;
    if (next?.available && durationMs - positionMs < PREPARE_NEXT_BEFORE_MS) this.prepare(next.id);
  }

  private prepare(trackId: string): void {
    const known = this.prepared.get(trackId);
    if (!this.services || this.preparing.has(trackId)) return;
    if (known && known.expiresAt - Date.now() > RENEW_BEFORE_MS) return;
    this.preparing.add(trackId);
    this.services
      .loadStream(trackId)
      .then((link) => {
        this.prepared.set(trackId, link);
      })
      .catch(() => {
        // The song itself may still be buffered. If not, playing it reports the problem.
      })
      .finally(() => {
        // Not on every report of the position when the connection is bad.
        setTimeout(() => this.preparing.delete(trackId), 5_000);
      });
  }

  /** The address expired, the connection broke, or the file cannot be played. */
  private handleAudioError(): void {
    const broken = this.audio.error?.code;
    const cannotPlay = broken === 3 || broken === 4;
    // A new link was refused as well, while the API could be reached: the file is the problem.
    if (cannotPlay && this.retries > 0 && !this.hasExpired() && navigator.onLine) this.skipBroken();
    else this.tryAgain();
  }

  /** Reconnects at the same position, waiting longer each time. */
  private tryAgain(): void {
    this.stopWaiting();
    const { positionMs } = usePlayerStore.getState();
    if (!this.wantsToPlay) {
      // Nobody is waiting for sound. The next press on play gets a new address.
      this.audio.removeAttribute('src');
      return;
    }
    this.set({ status: 'loading' });
    if (!navigator.onLine) {
      this.set({ notice: 'offline' });
      return; // Continues with the "online" event.
    }
    const delay = RETRY_DELAYS_MS[this.retries];
    if (delay === undefined) {
      this.fail();
      return;
    }
    this.retries++;
    if (this.retries > 1) this.set({ notice: 'slow' });
    this.retryTimer = setTimeout(() => void this.attach(positionMs), delay);
  }

  private reconnect(): void {
    this.retries = 0;
    void this.attach(usePlayerStore.getState().positionMs);
  }

  private expectSound(): void {
    this.stopWaiting();
    this.slowTimer = setTimeout(() => {
      this.set({ notice: navigator.onLine ? 'slow' : 'offline' });
    }, SLOW_AFTER_MS);
    this.stallTimer = setTimeout(() => {
      this.tryAgain();
    }, STALLED_AFTER_MS);
  }

  private stopWaiting(): void {
    clearTimeout(this.slowTimer);
    clearTimeout(this.stallTimer);
    clearTimeout(this.retryTimer);
  }

  private measure(): void {
    const now = this.audio.currentTime;
    const step = this.lastHeardAt === null ? 0 : now - this.lastHeardAt;
    this.lastHeardAt = now;
    if (!this.listening || step <= 0 || step > MAX_STEP_S) return;
    // It really plays, so earlier trouble is over.
    this.retries = 0;
    this.skipsInARow = 0;
    this.services?.listener.heard(step * 1000);
  }

  private finishListening(how: 'completed' | 'skipped' | 'stopped'): void {
    if (!this.listening) return;
    this.listening = false;
    this.lastHeardAt = null;
    this.services?.listener.ended(how);
  }

  private startAudio(): void {
    this.set({ status: 'loading' });
    this.expectSound();
    this.audio.play().catch((error: unknown) => {
      // AbortError only means that another load or a pause came first.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (error instanceof DOMException && error.name === 'NotSupportedError') return; // Also an "error" event.
      this.wantsToPlay = false;
      this.stopWaiting();
      this.set({ status: 'paused', notice: null });
    });
  }

  private handleEnded(): void {
    this.measure();
    this.finishListening('completed');
    const { queue, index, repeat } = usePlayerStore.getState();
    if (repeat === 'one') {
      this.audio.currentTime = 0;
      this.startAudio();
    } else if (index + 1 < queue.length || repeat === 'all') {
      this.next();
    } else {
      this.wantsToPlay = false;
      this.audio.currentTime = 0;
      this.set({ status: 'paused', positionMs: 0 });
    }
  }

  /** Goes on with the next song, unless several in a row cannot be played. */
  private skipBroken(): void {
    const { queue, index } = usePlayerStore.getState();
    const title = queue[index]?.track.title ?? 'This song';
    this.stopWaiting();
    this.finishListening('stopped');
    this.skipsInARow++;
    if (this.wantsToPlay && index + 1 < queue.length && this.skipsInARow < MAX_SKIPS_IN_A_ROW) {
      showToast({ tone: 'error', message: `${title} can’t be played. Skipping to the next song.` });
      this.set({ index: index + 1 });
      void this.load(true);
      return;
    }
    this.wantsToPlay = false;
    this.audio.removeAttribute('src');
    this.set({ status: 'paused', notice: null });
    showToast({ tone: 'error', message: `${title} can’t be played.` });
  }

  private fail(): void {
    const track = selectTrack(usePlayerStore.getState());
    this.wantsToPlay = false;
    this.audio.removeAttribute('src');
    this.set({ status: 'paused', notice: null });
    showToast({
      tone: 'error',
      message: `Couldn’t play ${track?.title ?? 'this song'}. Check your connection.`,
      action: {
        label: 'Try again',
        onClick: () => {
          this.play();
        },
      },
    });
  }

  private describeToSystem(track: TrackSummary): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: artistNames(track.artists),
      album: track.album?.name ?? '',
      artwork: track.artwork ? [{ src: track.artwork.src, sizes: '320x320', type: 'image/webp' }] : [],
    });
  }

  /** Lets the lock screen draw its own seek bar. */
  private describePosition(): void {
    if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return;
    const { duration, currentTime } = this.audio;
    if (!Number.isFinite(duration) || duration <= 0) return;
    navigator.mediaSession.setPositionState({ duration, position: Math.min(currentTime, duration) });
  }

  private registerMediaKeys(): void {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    usePlayerStore.subscribe(({ status }) => {
      session.playbackState =
        status === 'idle' ? 'none' : status === 'paused' ? 'paused' : 'playing';
    });
    session.setActionHandler('play', () => {
      this.play();
    });
    session.setActionHandler('pause', () => {
      this.pause();
    });
    session.setActionHandler('nexttrack', this.next);
    session.setActionHandler('previoustrack', this.previous);
    session.setActionHandler('stop', () => {
      this.pause();
    });
    session.setActionHandler('seekbackward', ({ seekOffset }) => {
      this.seek(usePlayerStore.getState().positionMs - (seekOffset ?? 10) * 1000);
    });
    session.setActionHandler('seekforward', ({ seekOffset }) => {
      this.seek(usePlayerStore.getState().positionMs + (seekOffset ?? 10) * 1000);
    });
    session.setActionHandler('seekto', ({ seekTime }) => {
      if (seekTime !== undefined) this.seek(seekTime * 1000);
    });
  }
}

export const player = new PlayerEngine(new Audio());

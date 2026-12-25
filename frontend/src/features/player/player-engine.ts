import { artistNames, type TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import {
  type PlayerState,
  type QueueEntry,
  selectTrack,
  type TrackDetails,
  usePlayerStore,
} from './player-store';

type LoadDetails = (trackId: string) => Promise<TrackDetails>;

const RESTART_AFTER_MS = 3_000;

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
  private loadDetails: LoadDetails | null = null;
  private nextEntry = 1;
  /** Increases with every load, so a slow answer for an earlier track is ignored. */
  private loadId = 0;
  private wantsToPlay = false;
  private startAtMs = 0;
  /** False from the start of a load until the new audio is readable. */
  private ready = false;
  /** Original order, kept while shuffle is on. */
  private unshuffled: readonly QueueEntry[] | null = null;

  private readonly audio: HTMLAudioElement;

  constructor(audio: HTMLAudioElement) {
    this.audio = audio;
    const { set } = this;
    audio.preload = 'auto';
    audio.volume = usePlayerStore.getState().volume;
    audio.addEventListener('timeupdate', () => {
      // The old track can still report its position after a new one was chosen.
      if (this.ready && !audio.seeking) set({ positionMs: audio.currentTime * 1000 });
    });
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration)) set({ durationMs: audio.duration * 1000 });
      if (this.startAtMs > 0) audio.currentTime = this.startAtMs / 1000;
      this.startAtMs = 0;
      this.ready = true;
    });
    audio.addEventListener('playing', () => {
      set({ status: 'playing' });
    });
    audio.addEventListener('waiting', () => {
      if (this.wantsToPlay) set({ status: 'loading' });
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
      if (!audio.getAttribute('src')) return;
      if (this.hasExpired()) this.reload();
      else this.fail();
    });
    this.registerMediaKeys();
  }

  /** Set once at startup. */
  connect(loadDetails: LoadDetails): void {
    this.loadDetails = loadDetails;
  }

  /** Replaces the queue and plays. */
  playTracks(tracks: readonly TrackSummary[], startIndex = 0, sourceId: string | null = null): void {
    this.setQueue(tracks, startIndex, sourceId);
    void this.load(true);
  }

  /** Puts a queue in place without playing it, for example the last session. */
  restore(tracks: readonly TrackSummary[], index: number, positionMs: number, sourceId: string): void {
    if (usePlayerStore.getState().queue.length > 0) return;
    this.setQueue(tracks, index, sourceId);
    void this.load(false, positionMs);
  }

  toggle = (): void => {
    const { status } = usePlayerStore.getState();
    if (status === 'playing' || status === 'loading') this.pause();
    else this.play();
  };

  play(): void {
    if (!selectTrack(usePlayerStore.getState())) return;
    this.wantsToPlay = true;
    if (this.audio.getAttribute('src') && !this.hasExpired()) this.startAudio();
    else void this.load(true, usePlayerStore.getState().positionMs);
  }

  /** Stops and forgets everything, for example at logout. */
  clear(): void {
    this.loadId++;
    this.wantsToPlay = false;
    this.ready = false;
    this.unshuffled = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.set({ queue: [], index: 0, sourceId: null, status: 'idle', positionMs: 0, durationMs: 0, details: null });
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  }

  pause(): void {
    this.wantsToPlay = false;
    this.audio.pause();
    if (selectTrack(usePlayerStore.getState())) this.set({ status: 'paused' });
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

  private setQueue(tracks: readonly TrackSummary[], startIndex: number, sourceId: string | null): void {
    const chosen = tracks[startIndex];
    const playable = tracks.filter((track) => track.available || track === chosen);
    const queue = playable.map((track) => this.entry(track));
    const index = Math.max(0, chosen ? playable.indexOf(chosen) : 0);
    const { shuffle } = usePlayerStore.getState();
    this.unshuffled = shuffle ? queue : null;
    const first = queue[index];
    if (shuffle && first) {
      const rest = shuffled(queue.filter((entry) => entry !== first));
      this.set({ queue: [first, ...rest], index: 0, sourceId });
    } else {
      this.set({ queue, index, sourceId });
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

  private hasExpired(): boolean {
    const { details } = usePlayerStore.getState();
    return details !== null && Date.now() >= details.expiresAt;
  }

  /** Gets a new signed address and continues at the same position. */
  private reload(): void {
    void this.load(this.wantsToPlay, usePlayerStore.getState().positionMs);
  }

  private jumpTo(index: number): void {
    this.set({ index });
    void this.load(true);
  }

  private async load(autoplay: boolean, startAtMs = 0): Promise<void> {
    const track = selectTrack(usePlayerStore.getState());
    if (!track || !this.loadDetails) return;
    const loadId = ++this.loadId;
    this.wantsToPlay = autoplay;
    this.ready = false;
    this.startAtMs = startAtMs;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.set({
      status: autoplay ? 'loading' : 'paused',
      positionMs: startAtMs,
      durationMs: track.durationMs,
      details: null,
    });
    this.describeToSystem(track);
    try {
      const details = await this.loadDetails(track.id);
      if (loadId !== this.loadId) return;
      this.set({ details });
      this.audio.src = details.url;
      if (this.wantsToPlay) this.startAudio();
    } catch {
      if (loadId === this.loadId) this.fail();
    }
  }

  private startAudio(): void {
    this.set({ status: 'loading' });
    this.audio.play().catch((error: unknown) => {
      // AbortError only means that another load or a pause came first.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.wantsToPlay = false;
      this.set({ status: 'paused' });
    });
  }

  private handleEnded(): void {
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

  private fail(): void {
    const track = selectTrack(usePlayerStore.getState());
    this.wantsToPlay = false;
    this.audio.removeAttribute('src');
    this.set({ status: 'paused' });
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
      artwork: track.artwork ? [{ src: track.artwork.src }] : [],
    });
  }

  private registerMediaKeys(): void {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    session.setActionHandler('play', () => {
      this.play();
    });
    session.setActionHandler('pause', () => {
      this.pause();
    });
    session.setActionHandler('nexttrack', this.next);
    session.setActionHandler('previoustrack', this.previous);
    session.setActionHandler('seekto', ({ seekTime }) => {
      if (seekTime !== undefined) this.seek(seekTime * 1000);
    });
  }
}

export const player = new PlayerEngine(new Audio());

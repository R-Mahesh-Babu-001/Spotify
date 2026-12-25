import type { TrackSummary } from '@/components/music/types';
import type { ListenObserver } from '@/features/player/player-engine';
import type { PlaySource } from '@/features/player/player-store';

/** One listen to one song. It is sent again as it grows; the server keeps the highest value. */
export type Listen = {
  id: string;
  song_id: string;
  app_session_id: string;
  started_at: string;
  played_ms: number;
  completed: boolean;
  skipped: boolean;
  source: string | null;
};

export type Visit = { id: string; startedAt: number; activeMs: number; lastActiveAt: number };

export type EventsBody = {
  sent_at: string;
  app_session: { id: string; device_type: DeviceType; started_at: string; active_ms: number } | null;
  plays: Listen[];
};
export type DeviceType = 'android' | 'ios' | 'web';
/** `rejected` means that sending it again will never work. */
export type SendResult = 'sent' | 'failed' | 'rejected';
type Send = (body: EventsBody, options: { keepalive: boolean }) => Promise<SendResult>;

type Saved = {
  userId: string;
  updatedAt: number;
  visit: Visit | null;
  /** Finished listens that the server has not confirmed yet. */
  waiting: Listen[];
  current: Listen | null;
};

const HEARTBEAT_MS = 30_000;
/** After this long without activity, the next activity is a new visit. */
const NEW_VISIT_AFTER_MS = 30 * 60_000;
/** A longer step means the device was asleep. Hidden pages get one timer a minute. */
const MAX_STEP_MS = 90_000;
const SAVE_EVERY_MS = 5_000;
const ABANDONED_AFTER_MS = 5 * 60_000;
const COUNTS_AT_MS = 30_000;
const MAX_WAITING = 500;
const BATCH = 50;
const PREFIX = 'lowtide-tracking:';

export function deviceType(agent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): DeviceType {
  if (/android/i.test(agent)) return 'android';
  // iPads say that they are Macs, but no Mac has a touch screen.
  if (/iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && touchPoints > 1)) return 'ios';
  return 'web';
}

function tabId(): string {
  const known = sessionStorage.getItem('lowtide-tab');
  if (known) return known;
  const id = crypto.randomUUID();
  sessionStorage.setItem('lowtide-tab', id);
  return id;
}

/**
 * Measures listening and time in the app. Everything has a unique ID and is saved on the device
 * until the server confirms it, so a lost connection neither loses nor repeats anything.
 */
export class Tracker implements ListenObserver {
  private userId: string | null = null;
  private visit: Visit | null = null;
  private waiting: Listen[] = [];
  private current: Listen | null = null;
  /** The listen that a page refresh interrupted. It goes on if the same song does. */
  private interrupted: Listen | null = null;

  /** Heard this much, the listen counts as a play and is sent at once. */
  private countsAtMs = 0;

  private playing = false;
  private activeSince: number | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private savedAt = 0;
  private sending: Promise<void> | null = null;
  private readonly send: Send;

  constructor(send: Send) {
    this.send = send;
  }

  /** Call when somebody is logged in. */
  start(userId: string): void {
    if (this.userId === userId) return;
    this.userId = userId;
    this.load();
    document.addEventListener('visibilitychange', this.update);
    window.addEventListener('pagehide', this.leave);
    window.addEventListener('online', this.flushSoon);
    this.update();
    this.flushSoon();
  }

  /** Sends what is left. Logging out also forgets it on this device; an expired login keeps it. */
  async stop({ forget }: { forget: boolean }): Promise<void> {
    if (!this.userId) return;
    this.ended('stopped');
    this.pauseClock();
    this.save();
    if (forget) await this.flush();
    document.removeEventListener('visibilitychange', this.update);
    window.removeEventListener('pagehide', this.leave);
    window.removeEventListener('online', this.flushSoon);
    if (forget) this.remove(this.key());
    this.userId = null;
    this.visit = null;
    this.waiting = [];
    this.interrupted = null;
  }

  // Listening

  began(track: TrackSummary, source: PlaySource | null): void {
    if (!this.userId) return;
    this.countsAtMs = Math.min(COUNTS_AT_MS, track.durationMs / 2);
    const { interrupted } = this;
    this.interrupted = null;
    if (interrupted?.song_id === track.id) {
      this.current = interrupted;
      return;
    }
    if (interrupted) this.keep(interrupted);
    this.current = {
      id: crypto.randomUUID(),
      song_id: track.id,
      app_session_id: this.currentVisit().id,
      started_at: new Date().toISOString(),
      played_ms: 0,
      completed: false,
      skipped: false,
      source: source?.kind ?? null,
    };
  }

  heard(ms: number): void {
    if (!this.current) return;
    const before = this.current.played_ms;
    this.current.played_ms += ms;
    if (before < this.countsAtMs && this.current.played_ms >= this.countsAtMs) this.flushSoon();
    if (Date.now() - this.savedAt > SAVE_EVERY_MS) this.save();
  }

  ended(how: 'completed' | 'skipped' | 'stopped'): void {
    if (!this.current) return;
    this.current.completed = how === 'completed';
    this.current.skipped = how === 'skipped';
    this.keep(this.current);
    this.current = null;
    this.save();
    this.flushSoon();
  }

  // Time in the app

  setPlaying(playing: boolean): void {
    if (this.playing === playing) return;
    this.playing = playing;
    this.update();
  }

  /** The clock runs while the app is visible or music plays, and stops otherwise. */
  private readonly update = (): void => {
    if (!this.userId) return;
    const active = document.visibilityState === 'visible' || this.playing;
    if (active && this.activeSince === null) {
      this.currentVisit();
      this.activeSince = performance.now();
      this.timer = setInterval(() => {
        this.countTime();
        this.save();
        void this.flush();
      }, HEARTBEAT_MS);
    } else if (!active && this.activeSince !== null) {
      this.pauseClock();
      this.save();
      void this.flush(true);
    }
  };

  private pauseClock(): void {
    this.countTime();
    clearInterval(this.timer);
    this.activeSince = null;
  }

  private countTime(): void {
    if (this.activeSince === null) return;
    const now = performance.now();
    const visit = this.currentVisit();
    visit.activeMs += Math.min(now - this.activeSince, MAX_STEP_MS);
    visit.lastActiveAt = Date.now();
    this.activeSince = now;
  }

  private currentVisit(): Visit {
    const now = Date.now();
    if (!this.visit || now - this.visit.lastActiveAt > NEW_VISIT_AFTER_MS) {
      this.visit = { id: crypto.randomUUID(), startedAt: now, activeMs: 0, lastActiveAt: now };
    }
    return this.visit;
  }

  private readonly leave = (): void => {
    this.countTime();
    this.save();
    void this.flush(true);
  };

  // Sending

  private readonly flushSoon = (): void => {
    void this.flush();
  };

  /** `keepalive` lets the browser finish the request after the page has closed. */
  async flush(keepalive = false): Promise<void> {
    if (keepalive) {
      await this.sendNow(true);
      return;
    }
    // One at a time. A second call waits for the first, then sends what is new.
    while (this.sending) await this.sending;
    this.sending = this.sendNow(false).finally(() => {
      this.sending = null;
    });
    await this.sending;
  }

  private async sendNow(keepalive: boolean): Promise<void> {
    const { userId } = this;
    const finished = this.waiting.slice(0, BATCH);
    const { current, visit } = this;
    const plays = current && current.played_ms > 0 ? [...finished, current] : finished;
    if (!userId || (plays.length === 0 && !visit)) return;
    const result = await this.send(
      {
        sent_at: new Date().toISOString(),
        app_session: visit && {
          id: visit.id,
          device_type: deviceType(),
          started_at: new Date(visit.startedAt).toISOString(),
          active_ms: Math.round(visit.activeMs),
        },
        plays: plays.map((play) => ({ ...play, played_ms: Math.round(play.played_ms) })),
      },
      { keepalive },
    );
    if (result === 'failed' || userId !== this.userId) return;
    this.waiting = this.waiting.filter((play) => !finished.includes(play));
    this.save();
    if (this.waiting.length > 0 && !keepalive) await this.sendNow(false);
  }

  private keep(listen: Listen): void {
    if (listen.played_ms > 0) this.waiting = [...this.waiting, listen].slice(-MAX_WAITING);
  }

  // Saving on this device. Every tab has its own record, so tabs do not overwrite each other.

  private key(): string {
    return PREFIX + tabId();
  }

  private save(): void {
    if (!this.userId) return;
    this.savedAt = Date.now();
    const saved: Saved = {
      userId: this.userId,
      updatedAt: this.savedAt,
      visit: this.visit,
      waiting: this.waiting,
      current: this.current ?? this.interrupted,
    };
    try {
      localStorage.setItem(this.key(), JSON.stringify(saved));
    } catch {
      // Storage is full or blocked. Events are still sent while the app is open.
    }
  }

  private read(key: string): Saved | null {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null;
    } catch {
      return null;
    }
  }

  private remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing was saved either.
    }
  }

  private load(): void {
    const own = this.key();
    const mine = this.read(own);
    if (mine?.userId === this.userId) {
      this.visit = mine.visit;
      this.waiting = mine.waiting;
      if (mine.current && Date.now() - mine.updatedAt > NEW_VISIT_AFTER_MS) this.keep(mine.current);
      else this.interrupted = mine.current;
    }
    // Tabs that were closed before they could send everything. Records of other people are deleted.
    for (const key of Object.keys(localStorage).filter((name) => name.startsWith(PREFIX) && name !== own)) {
      const other = this.read(key);
      if (other?.userId === this.userId) {
        if (Date.now() - other.updatedAt < ABANDONED_AFTER_MS) continue; // That tab is still open.
        for (const listen of [...other.waiting, ...(other.current ? [other.current] : [])]) this.keep(listen);
      }
      this.remove(key);
    }
    this.save();
  }
}

import { useEffect, useRef } from 'react';
import { cx } from '@/lib/cx';

export type LyricLine = {
  /** Null when the lyrics have no timing. */
  timeMs: number | null;
  text: string;
};

type LyricsViewProps = {
  lines: readonly LyricLine[];
  positionMs: number;
  onSeek: (positionMs: number) => void;
  className?: string;
};

const RESUME_FOLLOWING_MS = 4_000;

export function activeLineIndex(lines: readonly LyricLine[], positionMs: number): number {
  return lines.findLastIndex((line) => line.timeMs !== null && line.timeMs <= positionMs);
}

/** Follows the song, and stops following for a moment when the listener scrolls. */
export function LyricsView({ lines, positionMs, onSeek, className }: LyricsViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const scrolledAt = useRef(Number.NEGATIVE_INFINITY);
  const activeIndex = activeLineIndex(lines, positionMs);

  useEffect(() => {
    const box = container.current;
    const line = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !line) return;
    if (performance.now() - scrolledAt.current < RESUME_FOLLOWING_MS) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({
      top: line.offsetTop - box.clientHeight / 3,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [activeIndex]);

  const markScrolled = () => {
    scrolledAt.current = performance.now();
  };

  return (
    <div
      ref={container}
      onWheel={markScrolled}
      onTouchMove={markScrolled}
      role="group"
      aria-label="Lyrics"
      // Without timed lines there is nothing to focus inside, so the box itself must scroll by keyboard.
      tabIndex={lines.some((line) => line.timeMs !== null) ? undefined : 0}
      className={cx('relative overflow-y-auto overscroll-contain', className)}
    >
      {lines.map((line, index) => {
        const { timeMs } = line;
        const key = `${String(index)}-${line.text}`;
        if (timeMs === null) {
          return (
            <p key={key} className="min-h-4 px-2 py-1">
              {line.text}
            </p>
          );
        }
        return (
          <button
            key={key}
            type="button"
            aria-current={index === activeIndex ? 'true' : undefined}
            onClick={() => {
              onSeek(timeMs);
            }}
            className={cx(
              'block min-h-touch w-full rounded-art px-2 py-1.5 text-left font-display text-lg font-semibold transition-colors -outline-offset-2 over:text-ink',
              index === activeIndex ? 'text-ink' : 'text-muted',
            )}
          >
            {line.text || <span aria-label="Instrumental">···</span>}
          </button>
        );
      })}
    </div>
  );
}

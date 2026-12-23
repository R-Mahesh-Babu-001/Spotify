import { type KeyboardEvent, type PointerEvent, useMemo, useRef, useState } from 'react';
import { useElementWidth } from '@/hooks/use-element-width';
import { cx } from '@/lib/cx';
import { formatTime, spokenTime } from '@/lib/format';
import { waveformPath } from './waveform-path';

type WaveformProps = {
  /** Loudness from 0 to 1. Without peaks a plain progress bar is shown. */
  peaks: readonly number[] | null;
  durationMs: number;
  positionMs: number;
  /** Called once, when the listener releases the pointer or presses a key. */
  onSeek: (positionMs: number) => void;
  disabled?: boolean;
  showTimes?: boolean;
  className?: string;
};

const HEIGHT = 56;
const SMALL_STEP_MS = 5_000;
const LARGE_STEP_MS = 30_000;

/** The seek bar: the track's own waveform, filled up to the current position. */
export function Waveform({
  peaks,
  durationMs,
  positionMs,
  onSeek,
  disabled = false,
  showTimes = true,
  className,
}: WaveformProps) {
  const track = useRef<HTMLDivElement>(null);
  const width = useElementWidth(track);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [hoverMs, setHoverMs] = useState<number | null>(null);

  const hasPeaks = peaks !== null && peaks.length > 0;
  // Built once per track and width. Progress only moves a clip, so the path is not redrawn.
  const path = useMemo(
    () => (hasPeaks && width > 0 ? waveformPath(peaks, width, HEIGHT) : ''),
    [hasPeaks, peaks, width],
  );

  const inactive = disabled || durationMs <= 0;
  const clamp = (ms: number) => Math.min(durationMs, Math.max(0, ms));
  const shownMs = clamp(scrubMs ?? positionMs);
  const toPercent = (ms: number) => (durationMs > 0 ? (ms / durationMs) * 100 : 0);
  const progress = toPercent(shownMs);
  const previewMs = scrubMs ?? hoverMs;

  function timeAt(event: PointerEvent<HTMLDivElement>): number {
    const box = event.currentTarget.getBoundingClientRect();
    return box.width > 0 ? clamp(((event.clientX - box.left) / box.width) * durationMs) : 0;
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (inactive) return;
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: positionMs - SMALL_STEP_MS,
      ArrowDown: positionMs - SMALL_STEP_MS,
      ArrowRight: positionMs + SMALL_STEP_MS,
      ArrowUp: positionMs + SMALL_STEP_MS,
      PageDown: positionMs - LARGE_STEP_MS,
      PageUp: positionMs + LARGE_STEP_MS,
      Home: 0,
      End: durationMs,
    };
    if (event.key === 'Escape') setScrubMs(null);
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    // The app also seeks with the arrow keys. Handle the key here only.
    event.stopPropagation();
    onSeek(clamp(target));
  }

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <div
        ref={track}
        role="slider"
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        aria-valuenow={Math.round(shownMs / 1000)}
        aria-valuetext={`${spokenTime(shownMs)} of ${spokenTime(durationMs)}`}
        aria-disabled={inactive || undefined}
        tabIndex={inactive ? -1 : 0}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          if (inactive || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setScrubMs(timeAt(event));
        }}
        onPointerMove={(event) => {
          if (inactive) return;
          if (scrubMs !== null) setScrubMs(timeAt(event));
          else if (event.pointerType === 'mouse') setHoverMs(timeAt(event));
        }}
        onPointerUp={(event) => {
          if (scrubMs === null) return;
          setScrubMs(null);
          onSeek(timeAt(event));
        }}
        onPointerCancel={() => {
          setScrubMs(null);
        }}
        onPointerLeave={() => {
          setHoverMs(null);
        }}
        className={cx(
          'relative h-14 touch-pan-y rounded-art select-none',
          inactive ? 'opacity-45' : 'cursor-pointer',
        )}
      >
        {hasPeaks ? (
          <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
            <path d={path} className="fill-control/60" />
            <path
              d={path}
              className="fill-accent"
              style={{ clipPath: `inset(0 ${String(100 - progress)}% 0 0)`, transformBox: 'view-box' }}
            />
          </svg>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-control/60"
          >
            <div className="h-full bg-accent" style={{ width: `${String(progress)}%` }} />
          </div>
        )}
        {/* The playhead is ink, so the position is clear without relying on marigold. */}
        {!inactive && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-ink"
            style={{ left: `${String(progress)}%` }}
          />
        )}
        {previewMs !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 rounded-art bg-ink px-1.5 py-0.5 text-xs font-semibold text-canvas tabular-nums"
            style={{ left: `clamp(1.25rem, ${String(toPercent(previewMs))}%, 100% - 1.25rem)` }}
          >
            {formatTime(previewMs)}
          </div>
        )}
      </div>
      {showTimes && (
        <div aria-hidden="true" className="flex justify-between text-xs text-muted tabular-nums">
          <span>{formatTime(shownMs)}</span>
          <span>{formatTime(durationMs)}</span>
        </div>
      )}
    </div>
  );
}

const BAR = 3;
const GAP = 2;
const MIN_LEVEL = 0.06;

/** Reduces or stretches peaks (0 to 1) to `count` values, keeping the loudest of each group. */
export function resamplePeaks(peaks: readonly number[], count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * peaks.length) / count);
    const end = Math.max(start + 1, Math.floor(((index + 1) * peaks.length) / count));
    let loudest = 0;
    for (let i = start; i < end; i++) loudest = Math.max(loudest, peaks[i] ?? 0);
    return Math.min(1, loudest);
  });
}

/** One SVG path holding every bar, centered vertically. */
export function waveformPath(peaks: readonly number[], width: number, height: number): string {
  const count = Math.max(1, Math.floor((width + GAP) / (BAR + GAP)));
  const step = width / count;
  return resamplePeaks(peaks, count)
    .map((level, index) => {
      const barHeight = Math.max(MIN_LEVEL, level) * height;
      const x = (index * step).toFixed(2);
      const y = ((height - barHeight) / 2).toFixed(2);
      return `M${x} ${y}h${String(BAR)}v${barHeight.toFixed(2)}h-${String(BAR)}z`;
    })
    .join('');
}

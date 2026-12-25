/** The smallest round step (1, 2 or 5 times a power of ten) with which `steps` steps reach `max`. */
export function niceStep(max: number, steps: number): number {
  const rough = Math.max(max, 1) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= rough - 1e-9);
  return Math.max(1, Math.round(step ?? 10 * power));
}

/** 24 hours in blocks of three, as the heatmap shows them. */
export function threeHourBlocks(hours: readonly number[]): number[] {
  return Array.from({ length: 8 }, (_, block) =>
    hours.slice(block * 3, block * 3 + 3).reduce((sum, value) => sum + value, 0),
  );
}

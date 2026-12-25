import { expect, it } from 'vitest';
import { niceStep, threeHourBlocks } from './scale';

it('chooses round axis steps that reach the highest value', () => {
  expect(niceStep(0, 3)).toBe(1);
  expect(niceStep(7, 3)).toBe(5);
  expect(niceStep(24_180, 3)).toBe(10_000);
  for (const max of [1, 2, 3, 4, 9, 31, 99, 1234]) expect(niceStep(max, 3) * 3).toBeGreaterThanOrEqual(max);
});

it('adds up the hours of a block', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => (hour >= 21 ? 2 : 0));
  expect(threeHourBlocks(hours)).toEqual([0, 0, 0, 0, 0, 0, 0, 6]);
});

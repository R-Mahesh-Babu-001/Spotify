import { expect, it } from 'vitest';
import { formatTime, spokenTime } from './format';

it('formats times', () => {
  expect([0, 65_900, 3_725_000, -5].map(formatTime)).toEqual(['0:00', '1:05', '1:02:05', '0:00']);
  expect([0, 61_000, 3_600_000].map(spokenTime)).toEqual(['0 seconds', '1 minute 1 second', '1 hour']);
});

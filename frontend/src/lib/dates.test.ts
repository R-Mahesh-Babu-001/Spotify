import { describe, expect, it } from 'vitest';
import { dayLabel, formatAgo, formatMoment, fromLocalInput, toLocalInput } from './dates';
import { formatBytes, formatChange, formatHours, formatNumber, formatPlayed } from './format';

const now = Date.parse('2026-12-25T06:00:00Z'); // 11:30 in India

describe('dates in India', () => {
  it('names the day as it is in India, not where the browser is', () => {
    expect(formatMoment('2026-12-24T19:00:00Z', now)).toBe('Today, 12:30 AM');
    expect(formatMoment('2026-12-24T18:00:00Z', now)).toBe('Yesterday, 11:30 PM');
    expect(formatMoment('2026-05-12T10:00:00Z', now)).toBe('May 12, 3:30 PM');
  });

  it('says how long ago something was', () => {
    expect(formatAgo('2026-12-25T05:59:40Z', { now })).toBe('Just now');
    expect(formatAgo('2026-12-25T05:48:00Z', { now })).toBe('12m ago');
    expect(formatAgo('2026-12-25T03:00:00Z', { now })).toBe('3h ago');
    expect(formatAgo('2026-12-24T03:00:00Z', { now })).toBe('Yesterday');
  });

  it('reads a chosen date and time as India time', () => {
    expect(fromLocalInput('2026-12-25T09:30')).toBe('2026-12-25T04:00:00.000Z');
    expect(toLocalInput('2026-12-25T04:00:00Z')).toBe('2026-12-25T09:30');
  });

  it('labels days', () => {
    expect(dayLabel('2026-12-25')).toBe('Fri');
    expect(dayLabel('2026-12-25', true)).toBe('25');
  });
});

it('writes numbers as in the design', () => {
  expect(formatNumber(24_180)).toBe('24,180');
  expect(formatNumber(142_800)).toBe('142.8K');
  expect(formatHours(87_300_000)).toBe('24h 15m');
  expect(formatHours(1_920_000)).toBe('32m');
  expect(formatHours(20_000)).toBe('20s');
  expect(formatHours(9_840 * 3_600_000)).toBe('9,840 hrs');
  expect(formatPlayed(228_000)).toBe('3m 48s');
  expect(formatChange(12.4)).toBe('+12.4%');
  expect(formatChange(-3)).toBe('−3%');
  expect(formatBytes(42_800_000)).toBe('42.8 MB');
});

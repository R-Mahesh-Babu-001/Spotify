import { expect, it } from 'vitest';
import { formatLength } from '@/lib/format';
import { sortItems } from './sort';

const items = [
  { title: 'b', added: '2026-01-02', played: null },
  { title: 'C', added: '2026-01-01', played: '2026-02-01' },
  { title: 'a', added: '2026-01-03', played: null },
];
const titles = (order: 'played' | 'added' | 'title') =>
  sortItems(items, order, (item) => item).map((item) => item.title).join('');

it('sorts the library', () => {
  expect(titles('played')).toBe('Cab');
  expect(titles('added')).toBe('abC');
  expect(titles('title')).toBe('abC');
});

it.each([[3_840_000, '1 hr 4 min'], [7_200_000, '2 hr'], [20_000, '1 min'], [3_590_000, '1 hr']])(
  'writes %i ms as %s',
  (ms, text) => {
    expect(formatLength(ms)).toBe(text);
  },
);

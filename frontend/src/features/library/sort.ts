export const sortOrders = [
  { id: 'played', label: 'Recently played' },
  { id: 'added', label: 'Recently added' },
  { id: 'title', label: 'Alphabetical' },
] as const;
export type SortOrder = (typeof sortOrders)[number]['id'];

type Facts = { title: string; added: string | null; played: string | null };

/** Never played comes last, newest first. Dates are ISO text from the server, so they compare as text. */
export function sortItems<T>(items: readonly T[], order: SortOrder, facts: (item: T) => Facts): T[] {
  const newest = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');
  return [...items].sort((x, y) => {
    const [a, b] = [facts(x), facts(y)];
    if (order === 'title') return a.title.localeCompare(b.title);
    if (order === 'added') return newest(a.added, b.added);
    return newest(a.played, b.played) || newest(a.added, b.added);
  });
}

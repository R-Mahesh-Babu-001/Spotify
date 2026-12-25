import { create } from 'zustand';

/** Something that was opened from the results. No image link, because those expire. */
export type RecentSearch = { kind: 'song' | 'artist' | 'album'; id: string; title: string; detail: string };

const PREFIX = 'lowtide-searches:';
const MAX = 8;

type State = { userId: string | null; items: RecentSearch[] };
export const useRecentSearches = create<State>()(() => ({ userId: null, items: [] }));

function change(items: RecentSearch[]): void {
  const { userId } = useRecentSearches.getState();
  useRecentSearches.setState({ items });
  try {
    if (!userId) return;
    // An empty list would still leave the user's ID on the device after logging out.
    if (items.length === 0) localStorage.removeItem(PREFIX + userId);
    else localStorage.setItem(PREFIX + userId, JSON.stringify(items));
  } catch {
    // Storage is full or blocked. The list lasts until the app closes.
  }
}

/** Hides the list, without deleting it. */
export function closeRecentSearches(): void {
  useRecentSearches.setState({ userId: null, items: [] });
}

/** Shows the list of this person. Lists of anybody else on this device are deleted. */
export function loadRecentSearches(userId: string): void {
  let items: RecentSearch[] = [];
  try {
    const others = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX) && key !== PREFIX + userId);
    for (const key of others) localStorage.removeItem(key);
    items = JSON.parse(localStorage.getItem(PREFIX + userId) ?? '[]') as RecentSearch[];
  } catch {
    // Nothing usable was saved.
  }
  useRecentSearches.setState({ userId, items });
}

const same = (a: RecentSearch, b: RecentSearch) => a.kind === b.kind && a.id === b.id;

export function addRecentSearch(item: RecentSearch): void {
  const { items } = useRecentSearches.getState();
  change([item, ...items.filter((other) => !same(item, other))].slice(0, MAX));
}

export function removeRecentSearch(item: RecentSearch): void {
  change(useRecentSearches.getState().items.filter((other) => !same(item, other)));
}

export function clearRecentSearches(): void {
  change([]);
}

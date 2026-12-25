import { useEffect } from 'react';
import { api } from '@/lib/api/client';

const PAUSE_MS = 2000;
const sent = new Set<string>();

/** Tells the team which searches find nothing, without a name. Half-typed words don't count. */
export function useSearchMiss(term: string, nothingFound: boolean): void {
  useEffect(() => {
    const key = term.toLowerCase();
    if (!nothingFound || term.length < 2 || sent.has(key)) return;
    const timer = setTimeout(() => {
      sent.add(key);
      // Only a statistic: when it fails, nobody has to know.
      void api.POST('/api/v1/search/misses', { body: { term } }).catch(() => undefined);
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [term, nothingFound]);
}

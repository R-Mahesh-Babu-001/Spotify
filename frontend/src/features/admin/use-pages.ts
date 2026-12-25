import { type InfiniteData, keepPreviousData, type QueryKey, useInfiniteQuery } from '@tanstack/react-query';

type PageOf<T> = { items: T[]; next_cursor: string | null; total?: number };

/** A long list, loaded page by page. */
export function usePages<T>(
  queryKey: QueryKey,
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<PageOf<T>>,
  /** Look again after this time while `when` holds, for example while songs are being processed. */
  watch?: { every: number; when: (items: readonly T[]) => boolean },
) {
  return useInfiniteQuery<PageOf<T>, Error, { items: T[]; total: number }, QueryKey, string | undefined>({
    queryKey,
    placeholderData: keepPreviousData,
    initialPageParam: undefined,
    queryFn: ({ pageParam, signal }) => load(pageParam, signal),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: ({ pages }: InfiniteData<PageOf<T>, string | undefined>) => ({
      items: pages.flatMap((page) => page.items),
      total: pages[0]?.total ?? 0,
    }),
    refetchInterval: ({ state }) =>
      watch && state.data?.pages.some((page) => watch.when(page.items)) ? watch.every : false,
  });
}

export type Pages<T> = ReturnType<typeof usePages<T>>;

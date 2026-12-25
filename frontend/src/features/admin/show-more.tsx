import { Button } from '@/components/ui/button';
import type { Pages } from './use-pages';

/** The button under a list that has another page. */
export function ShowMore<T>({ pages }: { pages: Pages<T> }) {
  if (!pages.hasNextPage) return null;
  return (
    <div className="flex justify-center pt-2">
      <Button variant="secondary" loading={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
        Show more
      </Button>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { CollectionTile } from '@/features/collection/collection-tile';
import { TrackList } from '@/features/collection/track-list';
import { UrlSearchField } from '@/features/shell/app-shell';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useCatalog } from '@/lib/catalog';
import { GenreTile } from './genre-tile';

export function ExplorePage() {
  const isPhone = useMediaQuery('(max-width: 47.99rem)');
  const [params] = useSearchParams();
  const query = params.get('q')?.trim() ?? '';
  return (
    <div className="flex flex-col gap-6">
      <h1 className={query ? 'sr-only' : 'text-2xl font-bold'}>
        {query ? `Results for ${query}` : 'Explore'}
      </h1>
      {isPhone && <UrlSearchField />}
      {query ? <Results query={query} /> : <Genres />}
    </div>
  );
}

function Genres() {
  const catalog = useCatalog();
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['genres'], queryFn: catalog.genres });
  if (isPending) return <Skeleton className="h-64" />;
  if (isError) {
    return (
      <ErrorState title="Genres didn’t load" message="Check your connection." onRetry={() => void refetch()} />
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 tablet:grid-cols-3 tablet:gap-4">
      {data.map((genre) => (
        <li key={genre.slug}>
          <GenreTile genre={genre} />
        </li>
      ))}
    </ul>
  );
}

function Results({ query }: { query: string }) {
  const catalog = useCatalog();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['search', query],
    queryFn: () => catalog.search(query),
    placeholderData: (previous) => previous,
  });
  if (isPending) return <Skeleton className="h-64" />;
  if (isError) {
    return (
      <ErrorState title="Search didn’t work" message="Check your connection." onRetry={() => void refetch()} />
    );
  }
  const collections = [...data.albums, ...data.playlists];
  if (data.tracks.length + collections.length === 0) {
    return (
      <EmptyState
        icon={SearchX}
        title={`Nothing matches “${query}”`}
        message="Check the spelling, or try an artist or album name."
      />
    );
  }
  return (
    <>
      {collections.length > 0 && (
        <section aria-labelledby="found-albums" className="flex flex-col gap-3">
          <h2 id="found-albums" className="text-xl font-bold">Albums and playlists</h2>
          <div className="grid grid-cols-2 gap-4 tablet:grid-cols-4 desk:grid-cols-5">
            {collections.map((collection) => (
              <CollectionTile key={`${collection.kind}-${collection.id}`} collection={collection} />
            ))}
          </div>
        </section>
      )}
      {data.tracks.length > 0 && (
        <section aria-labelledby="found-songs" className="flex flex-col gap-3">
          <h2 id="found-songs" className="text-xl font-bold">Songs</h2>
          <TrackList tracks={data.tracks} sourceId={`search:${query}`} />
        </section>
      )}
    </>
  );
}

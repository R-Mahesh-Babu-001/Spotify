import { useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import { CollectionTile } from '@/features/collection/collection-tile';
import { TrackList } from '@/features/collection/track-list';
import { type Collection, useCatalog } from '@/lib/catalog';
import { useLikes } from './likes-store';

export function LibraryPage() {
  const catalog = useCatalog();
  const likedIds = useLikes((state) => state.ids);
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['library'], queryFn: catalog.library });

  if (isPending) return <Skeleton className="h-96" />;
  if (isError) {
    return (
      <ErrorState title="Your library didn’t load" message="Check your connection." onRetry={() => void refetch()} />
    );
  }
  const liked = data.tracks.filter((track) => likedIds.has(track.id));
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Library</h1>
      <Tabs
        label="Library sections"
        tabs={[
          { value: 'albums', label: 'Albums', content: <Grid items={data.albums} /> },
          { value: 'playlists', label: 'Playlists', content: <Grid items={data.playlists} /> },
          {
            value: 'songs',
            label: 'Liked songs',
            content:
              liked.length > 0 ? (
                <TrackList tracks={liked} sourceId="liked" />
              ) : (
                <EmptyState
                  icon={Heart}
                  title="No liked songs yet"
                  message="Tap the heart in the player, or choose Like from a song’s menu."
                />
              ),
          },
        ]}
      />
    </div>
  );
}

function Grid({ items }: { items: readonly Collection[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 tablet:grid-cols-4 desk:grid-cols-5">
      {items.map((item) => (
        <CollectionTile key={item.id} collection={item} />
      ))}
    </div>
  );
}

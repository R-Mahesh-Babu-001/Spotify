import { useQuery } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { useParams } from 'react-router';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { TrackList } from '@/features/collection/track-list';
import { useCatalog } from '@/lib/catalog';

export function GenrePage() {
  const { slug = '' } = useParams();
  const catalog = useCatalog();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['genre', slug],
    queryFn: () => catalog.genre(slug),
  });
  if (isPending) return <Skeleton className="h-64" />;
  if (isError) {
    return (
      <ErrorState title="This genre didn’t load" message="Check your connection." onRetry={() => void refetch()} />
    );
  }
  if (!data) {
    return <EmptyState icon={Compass} title="We can’t find this genre" message="Browse the others in Explore." />;
  }
  return (
    <div className="flex flex-col gap-6">
      <header style={{ backgroundColor: data.genre.color }} className="rounded-panel p-5 text-on-accent tablet:p-7">
        <h1 className="text-2xl font-bold">{data.genre.name}</h1>
        <p>{data.tracks.length} songs</p>
      </header>
      <TrackList tracks={data.tracks} sourceId={`genre:${slug}`} />
    </div>
  );
}

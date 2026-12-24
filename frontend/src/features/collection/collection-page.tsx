import { useQuery } from '@tanstack/react-query';
import { Disc3, Pause, Play, Share2, Shuffle } from 'lucide-react';
import { useParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { PlaylistCover } from '@/components/music/tiles';
import { tintStyle } from '@/components/music/tint';
import type { TrackSummary } from '@/components/music/types';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast-store';
import { player } from '@/features/player/player-engine';
import { usePlayerStore } from '@/features/player/player-store';
import { type Collection, useCatalog } from '@/lib/catalog';
import { TrackList } from './track-list';
import { useCollectionPlayer } from './use-collection-player';

export function CollectionPage({ kind }: { kind: Collection['kind'] }) {
  const { id = '' } = useParams();
  const catalog = useCatalog();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['collection', kind, id],
    queryFn: () => catalog.collection(kind, id),
  });

  if (isPending) {
    return (
      <div role="status" aria-label={`Loading ${kind}`} className="flex flex-col gap-6">
        <div className="flex flex-col gap-6 tablet:flex-row">
          <Skeleton className="aspect-square w-56" />
          <Skeleton className="h-10 w-72" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorState
        title={`This ${kind} didn’t load`}
        message="Check your connection. Your music keeps playing."
        onRetry={() => void refetch()}
      />
    );
  }
  if (!data) {
    return (
      <EmptyState
        icon={Disc3}
        title={`We can’t find this ${kind}`}
        message="It may have been removed, or the link may be incomplete."
      />
    );
  }
  return <CollectionView collection={data.collection} tracks={data.tracks} />;
}

function CollectionView({ collection, tracks }: { collection: Collection; tracks: TrackSummary[] }) {
  const { playing, toggle } = useCollectionPlayer(collection);
  const { id, kind, title, subtitle, year, covers, tint } = collection;
  const minutes = Math.round(tracks.reduce((sum, track) => sum + track.durationMs, 0) / 60_000);
  const facts = [year, `${String(tracks.length)} songs`, `${String(minutes)} min`].filter(Boolean);

  function shufflePlay() {
    if (!usePlayerStore.getState().shuffle) player.toggleShuffle();
    player.playTracks(tracks, Math.floor(Math.random() * tracks.length), id);
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast({ message: 'Link copied' });
    } catch {
      showToast({ tone: 'error', message: 'Couldn’t copy the link. Copy it from the address bar.' });
    }
  }

  return (
    <article className="flex flex-col gap-6">
      <header
        style={tintStyle(tint)}
        className="flex flex-col gap-5 rounded-panel bg-tint p-5 tablet:flex-row tablet:items-end tablet:gap-7 tablet:p-7"
      >
        <div className="w-52 shrink-0 tablet:w-60">
          {kind === 'playlist' ? (
            <PlaylistCover covers={covers} />
          ) : (
            <Artwork artwork={covers[0] ?? null} alt={`Cover of ${title}`} sizes="240px" priority />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <h1 className="text-2xl font-bold break-words">{title}</h1>
            <p className="text-lg">{subtitle}</p>
            <p className="text-sm text-muted tabular-nums">{facts.join(' · ')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={playing ? Pause : Play} onClick={toggle}>
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button variant="secondary" icon={Shuffle} onClick={shufflePlay}>
              Shuffle
            </Button>
            <IconButton icon={Share2} label="Copy link" onClick={() => void share()} />
          </div>
        </div>
      </header>
      <TrackList tracks={tracks} sourceId={id} numbered={kind === 'album'} />
    </article>
  );
}

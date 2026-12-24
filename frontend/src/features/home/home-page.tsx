import { useQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { PlaylistCover } from '@/components/music/tiles';
import { tintStyle } from '@/components/music/tint';
import { artistNames } from '@/components/music/types';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { CollectionTile } from '@/features/collection/collection-tile';
import { useCollectionPlayer } from '@/features/collection/use-collection-player';
import { GenreTile } from '@/features/explore/genre-tile';
import { player } from '@/features/player/player-engine';
import { PlayerWaveform } from '@/features/player/player-parts';
import { selectTrack, usePlayerStore } from '@/features/player/player-store';
import { type Collection, type HomeFeed, useCatalog } from '@/lib/catalog';

export function HomePage() {
  const catalog = useCatalog();
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['home'], queryFn: catalog.home });

  // Puts the last session in the player, paused, so one press continues it.
  useEffect(() => {
    if (!data?.resume) return;
    const { tracks, index, positionMs, collection } = data.resume;
    player.restore(tracks, index, positionMs, collection.id);
  }, [data]);

  if (isPending) {
    return (
      <div role="status" aria-label="Loading home" className="flex flex-col gap-10">
        <Skeleton className="h-72" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorState
        title="Home didn’t load"
        message="Check your connection. Anything already playing carries on."
        onRetry={() => void refetch()}
      />
    );
  }
  const [featured, ...releases] = data.releases;
  return (
    <div className="flex flex-col gap-10 tablet:gap-12">
      <h1 className="sr-only">Home</h1>
      {data.resume && <ResumePanel resume={data.resume} />}

      <Section id="recent" title="Recently played">
        <ul className="grid gap-2 tablet:grid-cols-2 tablet:gap-3 desk:grid-cols-3">
          {data.recent.map((collection) => (
            <li key={collection.id}>
              <RecentItem collection={collection} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="releases" title="New releases">
        <div className="grid gap-5 tablet:grid-cols-2">
          {featured && <FeaturedRelease collection={featured} />}
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            {releases.slice(0, 4).map((collection) => (
              <CollectionTile key={collection.id} collection={collection} />
            ))}
          </div>
        </div>
      </Section>

      <Section id="mixes" title="Made for you">
        <ul
          // A deliberate sideways list. Focus moves it, and it snaps to each card.
          className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 tablet:-mx-6 tablet:scroll-px-6 tablet:px-6"
        >
          {data.mixes.map((collection) => (
            <li key={collection.id} className="w-72 shrink-0 snap-start">
              <MixCard collection={collection} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="genres" title="Follow a mood">
        <ul className="grid grid-cols-2 gap-3 tablet:grid-cols-3 tablet:gap-4">
          {data.genres.map((genre) => (
            <li key={genre.slug}>
              <GenreTile genre={genre} />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-4">
      <h2 id={`${id}-title`} className="text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Follows the player once the session is loaded, so it always shows where you are. */
function ResumePanel({ resume }: { resume: NonNullable<HomeFeed['resume']> }) {
  const current = usePlayerStore(selectTrack);
  const playing = usePlayerStore((state) => state.status === 'playing' || state.status === 'loading');
  const left = usePlayerStore((state) => state.queue.length - state.index - 1);
  const track = current ?? resume.tracks[resume.index];
  if (!track) return null;

  return (
    <section
      aria-labelledby="resume-title"
      style={tintStyle(track.artwork?.tint)}
      className="grid grid-cols-[7rem_1fr] items-center gap-4 rounded-panel bg-tint p-4 tablet:grid-cols-[15.75rem_1fr] tablet:grid-rows-[1fr_auto] tablet:gap-x-6 tablet:p-5"
    >
      <Link
        to={track.album ? `/album/${track.album.id}` : '/library'}
        aria-label={`Open ${track.album?.name ?? 'library'}`}
        className="rounded-art tablet:row-span-2"
      >
        <Artwork artwork={track.artwork} sizes="(min-width: 48rem) 252px, 112px" priority />
      </Link>
      <div className="min-w-0 tablet:self-start">
          <h2 id="resume-title" className="text-sm font-semibold">
            {playing ? 'Playing now' : 'Pick up where you left off'}
          </h2>
          <p className="line-clamp-2 font-display text-lg font-bold break-words tablet:text-2xl">{track.title}</p>
          <p className="truncate tablet:text-lg">{artistNames(track.artists)}</p>
      </div>
      <div className="col-span-2 flex min-w-0 flex-col gap-3 tablet:col-span-1">
        <PlayerWaveform />
        <div className="flex items-center gap-4">
          <Button icon={playing ? Pause : Play} onClick={player.toggle}>
            {playing ? 'Pause' : 'Keep listening'}
          </Button>
          {left > 0 && (
            <p className="text-sm text-muted">
              {left} more {left === 1 ? 'song' : 'songs'} after this
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function collectionPath({ kind, id }: Collection): string {
  return `/${kind}/${id}`;
}

function CollectionArt({ collection, sizes }: { collection: Collection; sizes: string }) {
  return collection.kind === 'playlist' ? (
    <PlaylistCover covers={collection.covers} />
  ) : (
    <Artwork artwork={collection.covers[0] ?? null} sizes={sizes} />
  );
}

function RecentItem({ collection }: { collection: Collection }) {
  const { playing, toggle } = useCollectionPlayer(collection);
  const { title, subtitle } = collection;
  return (
    <div className="flex items-center gap-1 rounded-panel bg-surface p-2 transition-colors over:bg-raised">
      <Link to={collectionPath(collection)} className="flex min-w-0 flex-1 items-center gap-3 rounded-art">
        <span className="w-14 shrink-0">
          <CollectionArt collection={collection} sizes="56px" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-muted">{subtitle}</span>
        </span>
      </Link>
      <IconButton
        icon={playing ? Pause : Play}
        filled
        label={`${playing ? 'Pause' : 'Play'} ${title}`}
        variant={playing ? 'primary' : 'quiet'}
        onClick={toggle}
      />
    </div>
  );
}

function FeaturedRelease({ collection }: { collection: Collection }) {
  const { playing, toggle } = useCollectionPlayer(collection);
  const { title, subtitle, tint } = collection;
  return (
    <article style={tintStyle(tint)} className="flex flex-col rounded-panel bg-tint p-5">
      <Link to={collectionPath(collection)} tabIndex={-1} aria-hidden="true">
        <CollectionArt collection={collection} sizes="(min-width: 48rem) 40vw, 90vw" />
      </Link>
      <div className="mt-auto flex items-center justify-between gap-4 pt-4">
        <Link to={collectionPath(collection)} className="min-w-0 rounded-art">
          <span className="block truncate font-display text-xl font-bold">{title}</span>
          <span className="block truncate">{subtitle}</span>
        </Link>
        <IconButton
          icon={playing ? Pause : Play}
          filled
          size="lg"
          variant="primary"
          label={`${playing ? 'Pause' : 'Play'} ${title}`}
          onClick={toggle}
        />
      </div>
    </article>
  );
}

function MixCard({ collection }: { collection: Collection }) {
  const { playing, toggle } = useCollectionPlayer(collection);
  const { title, subtitle, covers, tint } = collection;
  return (
    <article style={tintStyle(tint)} className="overflow-hidden rounded-panel bg-tint">
      <Link to={collectionPath(collection)} tabIndex={-1} aria-hidden="true" className="flex h-36 gap-0.5">
        {covers.map((cover, index) => (
          <span key={cover?.src ?? index} className="relative min-w-0 flex-1 overflow-hidden">
            <Artwork
              artwork={cover}
              sizes="144px"
              className="absolute left-1/2 h-full -translate-x-1/2 rounded-none"
            />
          </span>
        ))}
      </Link>
      <div className="flex items-center gap-2 py-2 pr-2 pl-4">
        <Link to={collectionPath(collection)} className="min-w-0 flex-1 rounded-art">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-muted">{subtitle}</span>
        </Link>
        <IconButton
          icon={playing ? Pause : Play}
          filled
          variant={playing ? 'primary' : 'quiet'}
          label={`${playing ? 'Pause' : 'Play'} ${title}`}
          onClick={toggle}
        />
      </div>
    </article>
  );
}

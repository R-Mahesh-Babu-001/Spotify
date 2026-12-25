import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { LibraryRow } from '@/components/music/library-row';
import { artistNames } from '@/components/music/types';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import { Add, Disc3, Ellipsis, ListEnd, Play, SwapVert } from '@/components/ui/icons';
import { Menu } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { playCollection } from '@/features/collection/play-collection';
import { collectionPath, useCollection } from '@/features/collection/use-collection';
import { player } from '@/features/player/player-engine';
import { AppHeader } from '@/features/shell/app-header';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { count } from '@/lib/format';
import { PlaylistForm } from './playlist-form';
import { type LibraryItem, useCreatePlaylist, useLibrary } from './playlists';
import { SongMenu } from './song-menu';
import { sortItems, type SortOrder, sortOrders } from './sort';

const filters = [
  { id: 'playlists', label: 'Playlists' },
  { id: 'songs', label: 'Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
] as const;
type Filter = (typeof filters)[number]['id'];

const kinds = { playlists: ['playlist', 'liked'], songs: [], albums: ['album'], artists: ['artist'] } as const;

const emptyTexts: Record<Filter, [title: string, message: string]> = {
  playlists: ['No playlists yet', 'Create one, then add songs from the menu next to any song.'],
  songs: ['No liked songs yet', 'Press the heart next to a song to keep it here.'],
  albums: ['No albums yet', 'Albums appear here when you like one of their songs.'],
  artists: ['No artists yet', 'Artists appear here when you like one of their songs.'],
};

export function LibraryPage() {
  const navigate = useNavigate();
  const create = useCreatePlaylist();
  const [creating, setCreating] = useState(false);
  // In the address, so that going back shows the same list.
  const [params, setParams] = useSearchParams();
  const filter = filters.find(({ id }) => id === params.get('show'))?.id ?? 'playlists';
  const order = sortOrders.find(({ id }) => id === params.get('sort'))?.id ?? 'played';

  function change(name: 'show' | 'sort', value: string) {
    setParams(
      (now) => {
        now.set(name, value);
        return now;
      },
      { replace: true, preventScrollReset: true },
    );
  }

  return (
    <>
      <AppHeader plain />
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 pt-2 desk:px-8 desk:pt-6">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-headline-lg leading-tight tracking-tight text-bright">Your Library</h1>
          <button
            type="button"
            onClick={() => {
              setCreating(true);
            }}
            className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-label-lg text-canvas transition before:absolute before:inset-x-0 before:-inset-y-0.5 active:scale-95 over:opacity-90"
          >
            <Add className="size-5" />
            Create playlist
          </button>
        </div>
        <div className="-mx-4 no-scrollbar overflow-x-auto px-4 desk:mx-0 desk:px-0">
          <div role="group" aria-label="Show" className="flex w-max gap-2">
            {filters.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => {
                  change('show', id);
                }}
                className={cx(
                  'relative h-9 rounded-full px-4 text-label-md leading-normal transition-colors before:absolute before:inset-x-0 before:-inset-y-1.5',
                  filter === id
                    ? 'bg-bright text-canvas'
                    : 'border border-raised bg-surface text-bright over:bg-raised',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {filter === 'songs' ? (
          <Songs order={order} onOrder={(id) => { change('sort', id); }} />
        ) : (
          <Items filter={filter} order={order} onOrder={(id) => { change('sort', id); }} />
        )}
      </div>
      {creating && (
        <PlaylistForm
          heading="Create playlist"
          submitLabel="Create"
          onClose={() => {
            setCreating(false);
          }}
          onSubmit={async (details) => {
            const { id } = await create.mutateAsync({ details });
            void navigate(`/playlist/${id}`);
          }}
        />
      )}
    </>
  );
}

type ListProps = { order: SortOrder; onOrder: (order: SortOrder) => void };

type SortRowProps = ListProps & { amount: number | undefined; without?: SortOrder };

function SortRow({ order, onOrder, amount, without }: SortRowProps) {
  return (
    <div className="flex h-9 items-center justify-between text-neutral">
      <Menu
        align="start"
        trigger={
          <button
            type="button"
            className="relative inline-flex h-9 items-center gap-1.5 rounded-art text-label-md leading-normal transition-colors before:absolute before:inset-x-0 before:-inset-y-1 over:text-bright"
          >
            <SwapVert className="size-4.5" />
            <span className="sr-only">Sort by: </span>
            {sortOrders.find(({ id }) => id === order)?.label}
          </button>
        }
        items={sortOrders.filter(({ id }) => id !== without).map(({ id, label }) => ({ label, onSelect: () => { onOrder(id); } }))}
      />
      {amount !== undefined && <span className="text-caption">{count(amount, 'item')}</span>}
    </div>
  );
}

function Items({ filter, order, onOrder }: ListProps & { filter: Exclude<Filter, 'songs'> }) {
  const library = useLibrary();
  const wanted: readonly string[] = kinds[filter];
  const items = library.data?.filter((item) => wanted.includes(item.kind));
  return (
    <>
      <SortRow order={order} onOrder={onOrder} amount={items?.length} />
      <List query={library} filter={filter} size={items?.length}>
        {items &&
          sortItems(items, order, (item) => ({
            title: item.title,
            added: item.added_at,
            played: item.played_at,
          })).map((item) => <Row key={`${item.kind}-${item.id ?? ''}`} item={item} />)}
      </List>
    </>
  );
}

function detail({ kind, subtitle, song_count: songs }: LibraryItem): string {
  if (kind === 'artist') return 'Artist';
  if (kind === 'album') return `Album • ${subtitle ?? ''}`;
  return `Playlist • ${count(songs, 'song')}`;
}

function Row({ item }: { item: LibraryItem }) {
  const id = item.id ?? 'me';
  const { kind, title } = item;
  return (
    <li>
      <LibraryRow
        title={title}
        detail={detail(item)}
        artwork={toArtwork(item.artwork)}
        action={collectionPath(kind, id)}
        menu={
          <Menu
            trigger={<IconButton icon={Ellipsis} label={`More options for ${title}`} variant="neutral" />}
            items={[
              { label: 'Play', icon: Play, onSelect: () => void playCollection(kind, id, title) },
              { label: 'Add to queue', icon: ListEnd, onSelect: () => void playCollection(kind, id, title, 'queue') },
            ]}
          />
        }
      />
    </li>
  );
}

function Songs({ order, onOrder }: ListProps) {
  const liked = useCollection('liked', 'me');
  const all = liked.data?.songs;
  // Liked songs arrive newest first, and the server does not say when each was last played.
  const songs =
    all && (order === 'title' ? [...all].sort((a, b) => a.title.localeCompare(b.title)) : all);
  return (
    <>
      <SortRow order={order === 'title' ? order : 'added'} without="played" onOrder={onOrder} amount={songs?.length} />
      <List query={liked} filter="songs" size={songs?.length}>
        {songs?.map((track, index) => (
          <li key={track.id} className="[contain-intrinsic-size:auto_4.5rem] [content-visibility:auto]">
            <LibraryRow
              title={track.title}
              detail={`Song • ${artistNames(track.artists)}`}
              artwork={track.artwork}
              action={() => {
                player.playTracks(songs, index, { kind: 'liked', id: 'me', title: 'Liked Songs' });
              }}
              menu={<SongMenu track={track} variant="neutral" />}
            />
          </li>
        ))}
      </List>
    </>
  );
}

type Query = { isPending: boolean; isFetching: boolean; refetch: () => Promise<unknown> };
type ListFrameProps = { query: Query; filter: Filter; size: number | undefined; children: React.ReactNode };

function List({ query, filter, size, children }: ListFrameProps) {
  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading your library" className="flex flex-col gap-2">
        {[1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-18" />
        ))}
      </div>
    );
  }
  if (size === undefined) {
    return (
      <ErrorState
        title="Couldn’t load your library"
        message="Check your connection. If music is playing, it keeps playing."
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (size === 0) {
    const [title, message] = emptyTexts[filter];
    return <EmptyState icon={Disc3} title={title} message={message} />;
  }
  return <ul className="flex flex-col gap-2">{children}</ul>;
}

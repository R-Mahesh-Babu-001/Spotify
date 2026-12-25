import { type ReactNode, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { GenreTile } from '@/components/music/genre-tile';
import type { ArtworkSource } from '@/components/music/types';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import { Search, X } from '@/components/ui/icons';
import { type Action, Press } from '@/components/ui/press';
import { SearchField } from '@/components/ui/search-field';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast-store';
import { SongList } from '@/features/library/song-list';
import { player } from '@/features/player/player-engine';
import { AppHeader } from '@/features/shell/app-header';
import { tellTeam } from '@/features/shell/tell-team';
import {
  addRecentSearch,
  clearRecentSearches,
  type RecentSearch,
  removeRecentSearch,
  useRecentSearches,
} from './recent-searches';
import { useSearchMiss } from './use-search-miss';
import { useDebounced, useGenres, useRecentDetails, useSearch } from './use-search';

const kindLabels = { song: 'Song', artist: 'Artist', album: 'Album' };

export function SearchPage() {
  // The text is in the address, so going back from a result shows the same results.
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const query = useDebounced(text.trim().slice(0, 100), 250);
  const search = useSearch(query);

  useEffect(() => {
    setParams(query ? { q: query } : {}, {
      replace: true,
      preventScrollReset: true,
    });
  }, [query, setParams]);

  return (
    <>
      <AppHeader />
      <div className="mx-auto max-w-5xl px-4 pt-2 desk:px-8 desk:pt-6">
        <h1 className="mb-4 text-headline-lg">Search</h1>
        <SearchField
          label="Search songs, artists, or albums"
          placeholder="Songs, artists, or albums"
          value={text}
          onValueChange={setText}
          loading={query !== '' && search.isFetching}
          shortcut="/"
          maxLength={100}
          enterKeyHint="search"
          autoComplete="off"
          className="mb-6"
        />
        {query ? (
          <Results query={query} search={search} />
        ) : (
          <>
            <Recent />
            <Genres />
          </>
        )}
      </div>
    </>
  );
}

function Results({ query, search }: { query: string; search: ReturnType<typeof useSearch> }) {
  const { data } = search;
  useSearchMiss(
    query,
    !!data && !search.isPlaceholderData && data.songs.length + data.artists.length + data.albums.length === 0,
  );
  if (search.isError) {
    return (
      <ErrorState
        title="Couldn’t search"
        message="Check your connection. If music is playing, it keeps playing."
        retrying={search.isFetching}
        onRetry={() => void search.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div role="status" aria-label="Searching" className="flex flex-col gap-2">
        {[1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-16" />
        ))}
      </div>
    );
  }
  const { songs, artists, albums } = data;
  const total = songs.length + artists.length + albums.length;
  return (
    <div className="flex flex-col gap-8">
      <p role="status" className="sr-only">
        {total === 0 ? 'Nothing found' : `${String(total)} results`}
      </p>
      {total === 0 && (
        <EmptyState
          icon={Search}
          title={`Nothing found for “${query}”`}
          message="Check the spelling, or try the name of a song, artist or album."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                tellTeam({ kind: 'song', title: query });
              }}
            >
              Request this song
            </Button>
          }
        />
      )}
      {songs.length > 0 && (
        <Group title="Songs">
          <SongList
            label="Songs"
            songs={songs}
            source={{ kind: 'search', id: query, title: `“${query}”` }}
            onPlay={(track) => {
              addRecentSearch({
                kind: 'song',
                id: track.id,
                title: track.title,
                detail: track.artists[0]?.name ?? '',
              });
            }}
          />
        </Group>
      )}
      {artists.length > 0 && (
        <Group title="Artists">
          <ul>
            {artists.map(({ id, name, artwork }) => (
              <Row
                key={id}
                title={name}
                detail="Artist"
                artwork={artwork}
                action={`/artist/${id}`}
                onOpen={() => {
                  addRecentSearch({
                    kind: 'artist',
                    id,
                    title: name,
                    detail: '',
                  });
                }}
              />
            ))}
          </ul>
        </Group>
      )}
      {albums.length > 0 && (
        <Group title="Albums">
          <ul>
            {albums.map(({ id, title, artist, artwork }) => (
              <Row
                key={id}
                title={title}
                detail={`Album • ${artist.name}`}
                artwork={artwork}
                action={`/album/${id}`}
                onOpen={() => {
                  addRecentSearch({
                    kind: 'album',
                    id,
                    title,
                    detail: artist.name,
                  });
                }}
              />
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 text-headline-sm">{title}</h2>
      {children}
    </section>
  );
}

type RowProps = {
  title: string;
  detail: string;
  artwork: ArtworkSource | null;
  action: Action;
  onOpen?: () => void;
  end?: ReactNode;
};

function Row({ title, detail, artwork, action, onOpen, end }: RowProps) {
  return (
    <li className="flex min-h-14 items-center justify-between rounded-panel transition-colors over:bg-surface">
      <span className="flex min-w-0 flex-1" onClickCapture={onOpen}>
        <Press action={action} className="relative flex min-w-0 flex-1 items-center gap-3 rounded-art py-1 text-left">
          <Artwork artwork={artwork} sizes="48px" className="size-12" />
          <span className="min-w-0">
            {typeof action !== 'string' && <span className="sr-only">Play </span>}
            <span className="block truncate text-body-lg">{title}</span>
            <span className="block truncate text-body-sm text-muted">{detail}</span>
          </span>
        </Press>
      </span>
      {end}
    </li>
  );
}

function Recent() {
  const items = useRecentSearches((state) => state.items);
  const details = useRecentDetails(items);
  if (items.length === 0) return null;

  function open(item: RecentSearch): Action {
    if (item.kind !== 'song') return `/${item.kind}/${item.id}`;
    return () => {
      const song = details.data?.songs[item.id];
      if (song)
        player.playTracks([song], 0, {
          kind: 'song',
          id: song.id,
          title: song.title,
        });
      else if (details.isPending) showToast({ message: 'One moment, the song is still loading.' });
      else
        showToast({
          tone: 'error',
          message: `Couldn’t play ${item.title}. It may not be available any more.`,
        });
    };
  }

  return (
    <section aria-labelledby="recent-searches" className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="recent-searches" className="text-headline-sm">
          Recent searches
        </h2>
        <button
          type="button"
          onClick={clearRecentSearches}
          className="-mr-2 flex min-h-touch items-center rounded-art px-2 text-body-sm text-muted transition active:scale-95 over:text-ink"
        >
          Clear all
        </button>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <Row
            key={`${item.kind}-${item.id}`}
            title={item.title}
            detail={[kindLabels[item.kind], item.detail].filter(Boolean).join(' • ')}
            artwork={details.data?.artwork[item.id] ?? null}
            action={open(item)}
            onOpen={() => {
              addRecentSearch(item);
            }}
            end={
              <IconButton
                icon={X}
                label={`Remove ${item.title}`}
                onClick={() => {
                  removeRecentSearch(item);
                }}
              />
            }
          />
        ))}
      </ul>
    </section>
  );
}

function Genres() {
  const genres = useGenres();
  if (genres.data?.length === 0) {
    return (
      <EmptyState
        icon={Search}
        title="Nothing to search yet"
        message="Songs, artists and albums can be found here once music is added."
      />
    );
  }
  return (
    <section aria-labelledby="genres">
      <h2 id="genres" className="mb-3 text-headline-sm">
        Browse genres
      </h2>
      {genres.isError ? (
        <ErrorState
          title="Couldn’t load genres"
          message="Check your connection and try again."
          retrying={genres.isFetching}
          onRetry={() => void genres.refetch()}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3 desk:grid-cols-4">
          {genres.data
            ? genres.data.map(({ id, slug, name, artwork }) => (
                <GenreTile key={id} to={`/genre/${slug}`} name={name} artwork={artwork} />
              ))
            : [1, 2, 3, 4, 5, 6].map((tile) => <Skeleton key={tile} className="h-24" />)}
        </div>
      )}
    </section>
  );
}

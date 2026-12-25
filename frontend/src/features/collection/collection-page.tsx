import { arrayMove } from '@dnd-kit/sortable';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import type { TrackSummary } from '@/components/music/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import {
  ArrowLeft, Disc3, Ellipsis, GripVertical, ListEnd, Pause, Pencil, Play, Share2, Shuffle, Trash2,
} from '@/components/ui/icons';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast-store';
import { DownloadButton } from '@/features/downloads/download-button';
import { PlaylistForm } from '@/features/library/playlist-form';
import {
  removeSong, saveOrder, useAddToPlaylist, useChangeSongs, useDeletePlaylist, useUpdatePlaylist,
} from '@/features/library/playlists';
import { SongList } from '@/features/library/song-list';
import { player } from '@/features/player/player-engine';
import { useIsSourcePlaying, usePlayerStore } from '@/features/player/player-store';
import { useAppConfig } from '@/features/shell/app-config';
import { useGoBack } from '@/hooks/use-go-back';
import { ApiError } from '@/lib/api/client';
import { count, formatLength } from '@/lib/format';
import { ReorderList } from './reorder-list';
import { type Collection, type CollectionKind, useCollection } from './use-collection';

const emptyMessages: Record<CollectionKind, string> = {
  playlist: 'Add songs from the menu next to any song.',
  album: 'This album has no songs yet.',
  artist: 'This artist has no songs yet.',
  genre: 'There are no songs in this genre yet.',
  liked: 'Press the heart next to a song to keep it here.',
  recent: 'Songs appear here after you have listened to them for a while.',
};

/** A playlist, album, artist or genre, liked songs, or recently played. */
export function CollectionPage({ kind }: { kind: CollectionKind }) {
  const { id = 'me' } = useParams();
  // Another collection starts with fresh state, for example not in edit mode.
  return <Loader key={`${kind}/${id}`} kind={kind} id={id} />;
}

function Loader({ kind, id }: { kind: CollectionKind; id: string }) {
  const query = useCollection(kind, id);
  if (query.data) return <Loaded collection={query.data} />;
  const problem = query.error instanceof ApiError ? query.error : null;
  return (
    <Frame>
      {query.isPending ? (
        <HeroSkeleton />
      ) : problem && [404, 422].includes(problem.status) ? (
        <EmptyState
          icon={Disc3}
          title="Not found"
          message={problem.status === 404 ? problem.message : 'The link is not complete.'}
        />
      ) : (
        <ErrorState
          title="Couldn’t load this page"
          message="Check your connection. If music is playing, it keeps playing."
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      )}
    </Frame>
  );
}

function Frame({ menu, children }: { menu?: React.ReactNode; children: React.ReactNode }) {
  const goBack = useGoBack();
  return (
    <div className="mx-auto max-w-5xl">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-header/95 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 desk:static desk:bg-transparent desk:px-8 desk:pt-6">
        <IconButton
          icon={ArrowLeft}
          label="Go back"
          variant="plain"
          onClick={goBack}
        />
        {menu}
      </header>
      <div className="px-4 desk:px-8">{children}</div>
    </div>
  );
}

function Loaded({ collection }: { collection: Collection }) {
  const { kind, id, title, songs, isMine } = collection;
  const source = { kind, id, title };
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const change = useChangeSongs(id);
  const add = useAddToPlaylist();

  function move(from: number, to: number) {
    const next = arrayMove(songs, from, to);
    change.mutate({ songs: next, save: () => saveOrder(id, next), failed: 'Couldn’t save the new order.' });
  }

  function remove(track: TrackSummary, index: number) {
    change.mutate({
      songs: songs.filter((song) => song.id !== track.id),
      save: () => removeSong(id, track.id),
      failed: `Couldn’t remove ${track.title}.`,
    });
    showToast({
      message: `Removed ${track.title}`,
      action: {
        label: 'Undo',
        onClick: () => {
          add.mutate(
            { id, song: track, position: index },
            {
              onError: () => {
                showToast({ tone: 'error', message: `Couldn’t put ${track.title} back.` });
              },
            },
          );
        },
      },
    });
  }

  const items: MenuItem[] = [
    {
      label: 'Add to queue',
      icon: ListEnd,
      disabled: songs.length === 0,
      onSelect: () => {
        for (const song of songs) player.addToQueue(song);
        showToast({ message: `Added ${count(songs.length, 'song')} to the queue` });
      },
    },
    ...(kind === 'liked' || kind === 'recent' || (isMine && !collection.isPublic)
      ? []
      : [{ label: 'Copy link', icon: Share2, onSelect: () => void copyLink() }]),
    ...(isMine
      ? ([
          { label: 'Edit details', icon: Pencil, onSelect: () => { setDialog('edit'); } },
          {
            label: 'Edit songs',
            icon: GripVertical,
            disabled: songs.length === 0,
            onSelect: () => { setEditing(true); },
          },
          'separator',
          { label: 'Delete playlist', icon: Trash2, destructive: true, onSelect: () => { setDialog('delete'); } },
        ] satisfies MenuItem[])
      : []),
  ];

  return (
    <Frame
      menu={
        editing ? (
          <Button variant="secondary" onClick={() => { setEditing(false); }}>
            Done
          </Button>
        ) : (
          <Menu
            trigger={<IconButton icon={Ellipsis} label={`Options for ${title}`} variant="plain" />}
            items={items}
          />
        )
      }
    >
      <div className="desk:flex desk:items-end desk:gap-8 desk:pb-6">
        <section className="flex flex-col items-center pt-2 pb-6 desk:shrink-0 desk:pb-0">
          <Artwork
            artwork={collection.artwork ?? songs[0]?.artwork ?? null}
            alt={`Cover of ${title}`}
            sizes="224px"
            priority
            className="w-56"
          />
        </section>
        <div className="min-w-0 desk:flex-1">
          <div className="-mt-1 pb-6 text-center desk:mt-0 desk:pb-2 desk:text-left">
            <h1 className="text-headline-lg break-words">{title}</h1>
            <p className="mt-1 text-body-sm text-muted">{describe(collection)}</p>
            {collection.description && (
              <p className="mt-2 text-body-md whitespace-pre-line text-muted">{collection.description}</p>
            )}
          </div>
          {songs.length > 0 && <Actions source={source} songs={songs} />}
        </div>
      </div>
      {songs.length === 0 ? (
        <EmptyState icon={Disc3} title="No songs yet" message={emptyMessages[kind]} />
      ) : editing ? (
        <ReorderList songs={songs} onMove={move} onRemove={remove} />
      ) : (
        <SongList
          label="Songs"
          songs={songs}
          source={source}
          {...(isMine && {
            menuFor: (track: TrackSummary, index: number) => [
              'separator' as const,
              { label: 'Remove from playlist', icon: Trash2, onSelect: () => { remove(track, index); } },
            ],
          })}
        />
      )}
      {dialog === 'edit' && <EditDialog collection={collection} onClose={() => { setDialog(null); }} />}
      {dialog === 'delete' && <DeleteDialog collection={collection} onClose={() => { setDialog(null); }} />}
    </Frame>
  );
}

function describe({ subtitle, songs, kind, isMine, isPublic }: Collection): string {
  const length = songs.reduce((sum, song) => sum + song.durationMs, 0);
  return [
    subtitle,
    count(songs.length, 'song'),
    songs.length > 0 && formatLength(length),
    kind === 'playlist' && isMine && (isPublic ? 'Public' : 'Private'),
  ]
    .filter(Boolean)
    .join(' • ');
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast({ message: 'Link copied' });
  } catch {
    showToast({ tone: 'error', message: 'Couldn’t copy the link. Copy it from the address bar.' });
  }
}

type ActionsProps = {
  source: { kind: CollectionKind; id: string; title: string };
  songs: readonly TrackSummary[];
};

function Actions({ source, songs }: ActionsProps) {
  const playing = useIsSourcePlaying(source.kind, source.id);
  const isCurrent = usePlayerStore((state) => state.source?.kind === source.kind && state.source.id === source.id);
  const Icon = playing ? Pause : Play;
  return (
    <section className="mb-4 flex items-center justify-between py-2 desk:mb-0 desk:flex-row-reverse desk:justify-end desk:gap-4">
      <div className="flex items-center gap-2">
        <IconButton
          icon={Shuffle}
          label="Shuffle and play"
          variant="raised"
          onClick={() => {
            if (!usePlayerStore.getState().shuffle) player.toggleShuffle();
            player.playTracks(songs, Math.floor(Math.random() * songs.length), source);
          }}
        />
        <DownloadButton title={source.title} songs={songs} />
      </div>
      <button
        type="button"
        aria-label={playing ? `Pause ${source.title}` : `Play ${source.title}`}
        onClick={() => {
          if (isCurrent) player.toggle();
          else player.playTracks(songs, 0, source);
        }}
        className="grid size-14 place-items-center rounded-full bg-accent text-on-accent transition active:scale-95 over:opacity-90"
      >
        <Icon filled className="size-7" />
      </button>
    </section>
  );
}

type DialogProps = { collection: Collection; onClose: () => void };

function EditDialog({ collection, onClose }: DialogProps) {
  const update = useUpdatePlaylist(collection.id);
  return (
    <PlaylistForm
      heading="Edit playlist"
      submitLabel="Save"
      initial={{
        title: collection.title,
        description: collection.description ?? '',
        is_public: collection.isPublic,
      }}
      onClose={onClose}
      onSubmit={async (details) => {
        await update.mutateAsync(details);
      }}
    />
  );
}

function DeleteDialog({ collection, onClose }: DialogProps) {
  const navigate = useNavigate();
  const remove = useDeletePlaylist(collection.id);
  const { name } = useAppConfig();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Delete ${collection.title}?`}
      description={`The playlist is deleted for good. Its songs stay on ${name}.`}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              remove.mutate(undefined, {
                onSuccess: () => {
                  showToast({ message: `Deleted ${collection.title}` });
                  void navigate('/library', { replace: true });
                },
                onError: () => {
                  showToast({ tone: 'error', message: 'Couldn’t delete it. Check your connection.' });
                },
              });
            }}
          >
            Delete playlist
          </Button>
        </>
      }
    />
  );
}

function HeroSkeleton() {
  return (
    <div role="status" aria-label="Loading songs">
      <div className="flex flex-col items-center gap-5 pt-2 pb-10 desk:items-start">
        <Skeleton className="size-56" />
        <Skeleton className="h-9 w-48" />
      </div>
      {[1, 2, 3, 4, 5].map((row) => (
        <Skeleton key={row} className="mb-2 h-16" />
      ))}
    </div>
  );
}

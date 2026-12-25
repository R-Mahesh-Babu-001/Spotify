import { create } from 'zustand';
import { useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import type { TrackSummary } from '@/components/music/types';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Add } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast-store';
import { toArtwork } from '@/lib/api/mappers';
import { onUserChange } from '@/lib/api/session';
import { count } from '@/lib/format';
import { PlaylistForm } from './playlist-form';
import { useAddToPlaylist, useCreatePlaylist, useLibrary } from './playlists';

type State = { song: TrackSummary | null };
const useStore = create<State>()(() => ({ song: null }));

/** Opens the list of playlists for a song. */
export function choosePlaylistFor(song: TrackSummary): void {
  useStore.setState({ song });
}

const close = () => {
  useStore.setState({ song: null });
};

onUserChange(close);

/** Render once, in the shell. */
export function AddToPlaylist() {
  const song = useStore((state) => state.song);
  if (!song) return null;
  return <Choose song={song} />;
}

function Choose({ song }: { song: TrackSummary }) {
  const library = useLibrary();
  const add = useAddToPlaylist();
  const create = useCreatePlaylist();
  const [creating, setCreating] = useState(false);
  const playlists = library.data?.filter((item) => item.kind === 'playlist');

  if (creating) {
    return (
      <PlaylistForm
        heading="Create playlist"
        submitLabel="Create"
        onClose={close}
        onSubmit={async (details) => {
          await create.mutateAsync({ details, songId: song.id });
          showToast({ message: `Added to ${details.title}` });
        }}
      />
    );
  }

  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Add to playlist"
    >
      <p className="truncate pb-3 text-body-md text-muted">{song.title}</p>
      <Button
        variant="secondary"
        icon={Add}
        onClick={() => {
          setCreating(true);
        }}
      >
        New playlist
      </Button>
      {library.isError ? (
        <div className="pt-4">
          <ErrorState
            title="Couldn’t load your playlists"
            message="Check your connection and try again."
            retrying={library.isFetching}
            onRetry={() => void library.refetch()}
          />
        </div>
      ) : (
        <ul className="pt-3">
          {playlists
            ? playlists.map(({ id, title, artwork, song_count }) => (
                <li key={id}>
                  <button
                    type="button"
                    disabled={add.isPending}
                    onClick={() => {
                      if (!id) return;
                      add.mutate(
                        { id, song },
                        {
                          onSuccess: () => {
                            showToast({ message: `Added to ${title}` });
                            close();
                          },
                          onError: () => {
                            showToast({ tone: 'error', message: `Couldn’t add it to ${title}. Try again.` });
                          },
                        },
                      );
                    }}
                    className="flex w-full items-center gap-3 rounded-art py-2 text-left over:bg-raised"
                  >
                    <Artwork artwork={toArtwork(artwork)} sizes="48px" className="size-12" />
                    <span className="min-w-0">
                      <span className="block truncate text-title-md">{title}</span>
                      <span className="block text-body-sm text-muted">{count(song_count, 'song')}</span>
                    </span>
                  </button>
                </li>
              ))
            : [1, 2, 3].map((item) => <Skeleton key={item} className="mb-2 h-14" />)}
        </ul>
      )}
    </BottomSheet>
  );
}

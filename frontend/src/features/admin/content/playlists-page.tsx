import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { FileButton } from '@/components/ui/file-drop';
import { IconButton } from '@/components/ui/icon-button';
import { Add, AddPhoto, Pencil, Trash2, X } from '@/components/ui/icons';
import { Switch } from '@/components/ui/switch';
import { showToast } from '@/components/ui/toast-store';
import { useObjectUrl } from '@/hooks/use-object-url';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { formatAgo } from '@/lib/dates';
import { count } from '@/lib/format';
import { useCan } from '../access';
import { headerButton, Loaded, Nothing, PageBody, panel, SubHeader } from '../admin-page';
import { Confirm } from '../confirm';
import { Sortable } from '../sortable';
import { IMAGE_ACCEPT, imageProblem } from '../upload/files';
import { sendImage } from '../upload/send';
import { type Schemas, useAction } from '../use-admin';
import { type PickedSong, SongPicker } from './song-picker';

type Playlist = Schemas['OfficialPlaylistDetails'];

export function PlaylistsPage() {
  const canEdit = useCan('editor');
  const [params, setParams] = useSearchParams();
  const editing = params.get('edit');
  const [round, setRound] = useState(0);
  const form = useRef<HTMLDivElement>(null);

  const all = useQuery({
    queryKey: ['admin', 'playlists'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/playlists')),
  });
  const current = useQuery({
    queryKey: ['admin', 'playlist', editing],
    enabled: editing !== null,
    // The form keeps its own copy, so a later refresh must not come in between.
    staleTime: 0,
    gcTime: 0,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/playlists/{playlist_id}', {
          params: { path: { playlist_id: editing ?? '' } },
        }),
      ),
  });

  const open = (id: string | null) => {
    setRound(round + 1);
    setParams(id ? { edit: id } : {}, { preventScrollReset: true });
    form.current?.scrollIntoView({ block: 'end' });
    form.current?.querySelector('input')?.focus({ preventScroll: true });
  };
  const visible = all.data?.filter((item) => item.is_public).length ?? 0;

  return (
    <>
      <SubHeader title="Official Playlists">
        {canEdit && (
          <button
            type="button"
            className={headerButton('stage')}
            onClick={() => {
              open(null);
            }}
          >
            + Create
          </button>
        )}
      </SubHeader>
      <PageBody gap="lg">
        <div className="grid items-start gap-6 desk:grid-cols-2">
          {canEdit && (
            <div ref={form} className="min-w-0">
              {editing ? (
                <Loaded query={current} what="this playlist" rowClass="h-24">
                  {(data) => (
                    <PlaylistEditor
                      key={`${data.id}-${String(round)}`}
                      playlist={data}
                      onDone={() => {
                        open(null);
                      }}
                    />
                  )}
                </Loaded>
              ) : (
                <PlaylistEditor
                  key={`new-${String(round)}`}
                  playlist={null}
                  onDone={() => {
                    open(null);
                  }}
                />
              )}
            </div>
          )}
          <section aria-labelledby="existing" className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="existing" className="text-title-md">
                Existing Official Playlists
              </h2>
              <span className="text-label-sm text-outline">{visible} published</span>
            </div>
            <Loaded query={all} what="the playlists" rowClass="h-19">
              {(items) =>
                items.length === 0 ? (
                  <Nothing>There are no official playlists yet.</Nothing>
                ) : (
                  <ul className="space-y-2.5">
                    {items.map((item) => (
                      <li key={item.id} className={cx(panel, 'flex items-center justify-between p-3')}>
                        <div className="flex min-w-0 items-center gap-3">
                          <Artwork artwork={toArtwork(item.artwork)} sizes="48px" className="size-12" />
                          <div className="min-w-0">
                            <p className="truncate text-title-sm">{item.title}</p>
                            <p className="truncate text-body-sm text-outline">
                              {count(item.song_count, 'track')} •{' '}
                              {item.is_public ? `Updated ${formatAgo(item.updated_at).toLowerCase()}` : 'Draft'}
                            </p>
                          </div>
                        </div>
                        {canEdit && (
                          <IconButton
                            icon={Pencil}
                            label={`Edit ${item.title}`}
                            onClick={() => {
                              open(item.id);
                            }}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )
              }
            </Loaded>
          </section>
        </div>
      </PageBody>
    </>
  );
}

const MAX_SONGS = 1000;

function PlaylistEditor({ playlist, onDone }: { playlist: Playlist | null; onDone: () => void }) {
  const [title, setTitle] = useState(playlist?.title ?? '');
  const [description, setDescription] = useState(playlist?.description ?? '');
  const [isPublic, setIsPublic] = useState(playlist?.is_public ?? false);
  const [songs, setSongs] = useState<PickedSong[]>(playlist?.songs ?? []);
  const [cover, setCover] = useState<File | null>(null);
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState<'songs' | 'delete' | null>(null);
  const url = useObjectUrl(cover);
  const artwork = url ? { src: url, srcSet: '' } : toArtwork(playlist?.artwork ?? null);
  const path = { playlist_id: playlist?.id ?? '' };

  const save = useAction(
    async () => {
      const body = {
        title,
        description: description.trim() || null,
        is_public: isPublic,
        song_ids: songs.map(({ id }) => id),
        ...(cover && { image_id: await sendImage(cover) }),
      };
      return playlist
        ? unwrap(
            api.PUT('/api/v1/admin/playlists/{playlist_id}', {
              params: { path },
              body,
            }),
          )
        : unwrap(api.POST('/api/v1/admin/playlists', { body }));
    },
    {
      success: `${title.trim()} is ${isPublic ? 'published' : 'saved as a draft'}`,
      onSuccess: onDone,
    },
  );
  const remove = useAction(
    () =>
      unwrap(
        api.DELETE('/api/v1/admin/playlists/{playlist_id}', {
          params: { path },
        }),
      ),
    {
      success: `${playlist?.title ?? ''} deleted`,
      refresh: ['admin', 'playlists'],
      onSuccess: onDone,
    },
  );

  const chooseCover = ([file]: File[]) => {
    if (!file) return;
    const problem = imageProblem(file);
    if (problem) showToast({ tone: 'error', message: problem });
    else setCover(file);
  };

  return (
    <section aria-labelledby="editor" className={cx(panel, 'space-y-4 p-4')}>
      <div className="flex items-center justify-between">
        <h2 id="editor" className="text-title-md">
          Create / Edit Official Playlist
        </h2>
        <span className="shrink-0 rounded-full border border-raised bg-bar px-2.5 py-1 text-label-sm text-accent">
          {isPublic ? 'Published' : 'Draft'}
        </span>
      </div>
      <div className="flex items-start gap-3">
        <FileButton
          label={artwork ? 'Change the cover' : 'Choose a cover'}
          accept={IMAGE_ACCEPT}
          onFiles={chooseCover}
          className="size-24 shrink-0 flex-col gap-1 rounded-art border border-dashed border-control bg-bar text-label-sm text-muted over:border-ink"
        >
          {artwork ? (
            <Artwork artwork={artwork} sizes="96px" className="size-full" />
          ) : (
            <>
              <AddPhoto className="size-6 text-accent" />
              Cover
            </>
          )}
        </FileButton>
        <div className="min-w-0 flex-1">
          <TextField
            label="Title"
            smallLabel
            background="bar"
            maxLength={100}
            value={title}
            error={checked && !title.trim() ? 'Enter a title.' : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        </div>
      </div>
      <TextArea
        label="Description"
        smallLabel
        placeholder="Add a short editorial note..."
        background="bar"
        rows={2}
        maxLength={500}
        value={description}
        onChange={(event) => {
          setDescription(event.target.value);
        }}
      />
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-label-md text-muted">Tracks (Drag to reorder)</h3>
          <span role="status" className="text-label-sm text-outline">
            {count(songs.length, 'song')}
          </span>
        </div>
        <Sortable
          label="Tracks in order"
          items={songs}
          idOf={(song) => song.id}
          nameOf={(song) => song.title}
          onReorder={setSongs}
          itemClass="min-h-14 rounded-art border border-raised bg-bar px-2 py-1.5"
          handleClass="mr-2.5 w-6 text-outline"
        >
          {(song) => (
            <>
              <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="mr-2.5 size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-title-sm">{song.title}</span>
                <span className="block truncate text-body-sm text-outline">{song.artist.name}</span>
              </span>
              <IconButton
                icon={X}
                label={`Remove ${song.title}`}
                onClick={() => {
                  setSongs(songs.filter(({ id }) => id !== song.id));
                }}
              />
            </>
          )}
        </Sortable>
        <button
          type="button"
          onClick={() => {
            setOpen('songs');
          }}
          className="flex min-h-touch w-full items-center justify-center gap-2 rounded-art border border-dashed border-control text-label-md text-muted transition-colors over:border-ink over:text-ink"
        >
          <Add className="size-5 text-accent" />
          Add songs
        </button>
      </div>
      <Switch label="Visible to listeners" hint="Off keeps it as a draft" checked={isPublic} onChange={setIsPublic} />
      <div className="flex items-center justify-end gap-2 pt-1">
        {playlist && (
          <span className="mr-auto">
            <IconButton
              icon={Trash2}
              label={`Delete ${playlist.title}`}
              variant="danger"
              onClick={() => {
                setOpen('delete');
              }}
            />
          </span>
        )}
        <Button variant="secondary" pill onClick={onDone}>
          Discard
        </Button>
        <Button
          pill
          loading={save.isPending}
          onClick={() => {
            setChecked(true);
            if (title.trim()) save.mutate();
          }}
        >
          Save Playlist
        </Button>
      </div>
      {open === 'songs' && (
        <SongPicker
          title="Add songs"
          chosen={songs}
          max={MAX_SONGS}
          onAdd={(song) => {
            setSongs((before) => [...before, song]);
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
      {open === 'delete' && playlist && (
        <Confirm
          title={`Delete ${playlist.title}?`}
          description="It disappears for all listeners. Its songs stay. This can’t be undone."
          confirmLabel="Delete"
          pending={remove.isPending}
          onConfirm={() => {
            remove.mutate();
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

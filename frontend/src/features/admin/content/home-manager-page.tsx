import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { BannerCard } from '@/components/music/banner-card';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SelectField, TextField } from '@/components/ui/field';
import { FileButton } from '@/components/ui/file-drop';
import { IconButton } from '@/components/ui/icon-button';
import { Add, AddCircle, AddPhoto, ChevronRight, Eye, X } from '@/components/ui/icons';
import { Switch } from '@/components/ui/switch';
import { showToast } from '@/components/ui/toast-store';
import { useObjectUrl } from '@/hooks/use-object-url';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { count, formatTime } from '@/lib/format';
import { useCan } from '../access';
import { headerButton, Loaded, Nothing, PageBody, panel, SubHeader } from '../admin-page';
import { Sortable } from '../sortable';
import { IMAGE_ACCEPT, imageProblem } from '../upload/files';
import { sendImage } from '../upload/send';
import { problemText, type Schemas, useAction } from '../use-admin';
import { type PickedSong, SongPicker } from './song-picker';

type Setup = Schemas['HomeSetup'];
type Section = Schemas['ManagedSection'];

const MAX_PINNED = 10;
const key = ['admin', 'home'];
const textButton =
  'relative inline-flex items-center gap-1 rounded-art text-label-sm text-accent before:absolute before:-inset-x-2 before:-inset-y-4 over:underline';

export function HomeManagerPage() {
  const setup = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/v1/admin/home')),
  });
  return (
    <>
      <SubHeader title="Home Manager">
        <Link to="/" className={cx(headerButton(), 'gap-1.5')}>
          <Eye className="size-4.5" />
          Preview Home
        </Link>
      </SubHeader>
      <PageBody gap="lg">
        <Loaded query={setup} what="the Home setup" rowClass="h-17">
          {(data) => <Manager setup={data} />}
        </Loaded>
      </PageBody>
    </>
  );
}

function Manager({ setup }: { setup: Setup }) {
  const client = useQueryClient();
  const canEdit = useCan('editor');
  const [open, setOpen] = useState<{ dialog: 'section'; section: Section } | { dialog: 'banner' | 'songs' } | null>(
    null,
  );
  const close = () => {
    setOpen(null);
  };
  const { sections, banner } = setup;
  // "Feature on Home" in the song form puts songs here too.
  const featured = sections.find(({ kind }) => kind === 'new_releases');

  // Shown at once. A problem brings the real state back.
  const show = (next: Section[]) => {
    client.setQueryData<Setup>(key, { ...setup, sections: next });
  };
  const reorder = useAction((next: Section[]) => {
    show(next);
    return unwrap(
      api.PUT('/api/v1/admin/home/order', {
        body: { section_ids: next.map(({ id }) => id) },
      }),
    ).catch((error: unknown) => {
      show(sections);
      throw error;
    });
  });
  const update = useAction(({ id, body }: { id: string; body: Schemas['SectionUpdate'] }) => {
    const { is_enabled: enabled } = body;
    if (typeof enabled === 'boolean') {
      show(sections.map((item) => (item.id === id ? { ...item, is_enabled: enabled } : item)));
    }
    return unwrap(
      api.PATCH('/api/v1/admin/home/sections/{section_id}', {
        params: { path: { section_id: id } },
        body,
      }),
    ).catch((error: unknown) => {
      show(sections);
      throw error;
    });
  });
  const pin = (songs: readonly PickedSong[]) => {
    if (featured)
      update.mutate({
        id: featured.id,
        body: { pinned_ids: songs.map(({ id }) => id) },
      });
  };

  return (
    <div className="grid items-start gap-6 desk:grid-cols-2">
      <section aria-labelledby="sections-heading">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 id="sections-heading" className="text-title-md">
              Home Sections
            </h2>
            <p className="text-body-sm text-muted">Drag handles to reorder feed priority</p>
          </div>
          <span className="rounded-full border border-raised bg-surface px-2.5 py-1 text-label-sm text-muted">
            {count(sections.length, 'module')}
          </span>
        </div>
        <Sortable
          label="Sections in order"
          items={sections}
          idOf={({ id }) => id}
          nameOf={({ title }) => title}
          disabled={!canEdit}
          onReorder={(next) => {
            reorder.mutate(next);
          }}
          gap="lg"
          itemClass={cx(panel, 'gap-2 p-3')}
          handleClass="-ml-1 w-11 text-muted"
        >
          {(section) => (
            <>
              <div className="min-w-0 flex-1 text-body-md">
                <div className="flex items-center gap-2">
                  <span className="truncate text-title-sm">{section.title}</span>
                  <span
                    aria-hidden="true"
                    className={cx('size-1.5 shrink-0 rounded-full', section.is_enabled ? 'bg-accent' : 'bg-highest')}
                  />
                </div>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Edit featured: ${section.title}`}
                    className={cx(textButton, 'mt-0.5')}
                    onClick={() => {
                      setOpen({ dialog: 'section', section });
                    }}
                  >
                    Edit featured
                    <ChevronRight className="size-3.5" />
                  </button>
                )}
              </div>
              <Switch
                label={`Show ${section.title}`}
                labelHidden
                checked={section.is_enabled}
                disabled={!canEdit}
                onChange={(is_enabled) => {
                  update.mutate({ id: section.id, body: { is_enabled } });
                }}
              />
            </>
          )}
        </Sortable>
      </section>

      <section aria-labelledby="featured-heading" className={cx(panel, 'space-y-4 p-4')}>
        <div className="flex items-center justify-between">
          <div>
            <h2 id="featured-heading" className="text-title-md">
              Featured Songs &amp; Banners
            </h2>
            <p className="text-body-sm text-muted">Pinned tracks and hero artwork</p>
          </div>
          {canEdit && featured && (
            <span className="-mr-2">
              <IconButton
                icon={AddCircle}
                label="Add featured song"
                variant="accent"
                onClick={() => {
                  setOpen({ dialog: 'songs' });
                }}
              />
            </span>
          )}
        </div>
        {featured && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-label-sm tracking-wider text-muted uppercase">
                Selected Tracks ({featured.pinned.length})
              </h3>
              {canEdit && (
                <button
                  type="button"
                  aria-label="Manage selected tracks"
                  className={textButton}
                  onClick={() => {
                    setOpen({ dialog: 'section', section: featured });
                  }}
                >
                  Manage
                </button>
              )}
            </div>
            {featured.pinned.length === 0 && <Nothing>Pinned songs come first in {featured.title}.</Nothing>}
            {featured.pinned.map((song) => (
              <div
                key={song.id}
                className="flex min-h-14 items-center gap-3 rounded-art border border-raised bg-bar p-2"
              >
                <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="size-10" />
                <SongText song={song} />
                {canEdit && (
                  <span className="-mr-1">
                    <IconButton
                      icon={X}
                      label={`Remove ${song.title}`}
                      onClick={() => {
                        const { pinned } = featured;
                        pin(pinned.filter(({ id }) => id !== song.id));
                        showToast({
                          message: `${song.title} is no longer featured`,
                          action: {
                            label: 'Undo',
                            onClick: () => {
                              pin(pinned);
                            },
                          },
                        });
                      }}
                    />
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-label-sm tracking-wider text-muted uppercase">Hero Banner Preview</h3>
            {canEdit && (
              <button
                type="button"
                className={textButton}
                onClick={() => {
                  setOpen({ dialog: 'banner' });
                }}
              >
                {banner ? 'Change Banner' : 'Add Banner'}
              </button>
            )}
          </div>
          {banner ? (
            <BannerCard title={banner.title} image={banner.image} />
          ) : (
            <Nothing>Home has no banner now.</Nothing>
          )}
        </div>
      </section>

      {open?.dialog === 'section' && <SectionDialog section={open.section} onClose={close} />}
      {open?.dialog === 'banner' && <BannerDialog banner={banner} onClose={close} />}
      {open?.dialog === 'songs' && featured && (
        <SongPicker
          title="Feature songs"
          chosen={featured.pinned}
          max={MAX_PINNED}
          onAdd={(song) => {
            pin([...featured.pinned, song]);
          }}
          onClose={close}
        />
      )}
    </div>
  );
}

function SongText({ song }: { song: PickedSong }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-title-sm">{song.title}</span>
      <span className="block truncate text-body-sm text-muted">
        {song.artist.name} • {formatTime(song.duration_ms ?? 0)}
      </span>
    </span>
  );
}

const noPins: Section['kind'][] = ['recently_played', 'made_for_you'];

function SectionDialog({ section, onClose }: { section: Section; onClose: () => void }) {
  const [title, setTitle] = useState(section.title);
  const [pinned, setPinned] = useState<PickedSong[]>(section.pinned);
  const [adding, setAdding] = useState(false);
  const canPin = !noPins.includes(section.kind);
  const save = useAction(
    () =>
      unwrap(
        api.PATCH('/api/v1/admin/home/sections/{section_id}', {
          params: { path: { section_id: section.id } },
          body: {
            title,
            ...(canPin && { pinned_ids: pinned.map(({ id }) => id) }),
          },
        }),
      ),
    { success: `${title.trim()} is saved`, onSuccess: onClose },
  );
  if (adding) {
    return (
      <SongPicker
        title="Pin songs"
        chosen={pinned}
        max={MAX_PINNED}
        onAdd={(song) => {
          setPinned((before) => [...before, song]);
        }}
        onClose={() => {
          setAdding(false);
        }}
      />
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Edit section"
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!title.trim()}
            loading={save.isPending}
            onClick={() => {
              save.mutate();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <TextField
        label="Title on Home"
        background="bar"
        maxLength={80}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      {canPin ? (
        <div className="space-y-2">
          <p className="text-label-md text-muted">Pinned songs come first. The rest follows by itself.</p>
          <Sortable
            label="Pinned songs in order"
            items={pinned}
            idOf={({ id }) => id}
            nameOf={(song) => song.title}
            onReorder={setPinned}
            itemClass="min-h-14 rounded-art border border-raised bg-bar px-2 py-1.5"
            handleClass="mr-2.5 w-6 text-outline"
          >
            {(song) => (
              <>
                <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="mr-2.5 size-10" />
                <SongText song={song} />
                <IconButton
                  icon={X}
                  label={`Remove ${song.title}`}
                  onClick={() => {
                    setPinned(pinned.filter(({ id }) => id !== song.id));
                  }}
                />
              </>
            )}
          </Sortable>
          <Button
            variant="secondary"
            icon={Add}
            onClick={() => {
              setAdding(true);
            }}
          >
            Add songs
          </Button>
        </div>
      ) : section.kind === 'made_for_you' ? (
        <p className="text-body-md text-muted">
          This section shows your published playlists.{' '}
          <Link to="/admin/playlists" className="text-accent underline underline-offset-4">
            Edit official playlists
          </Link>
        </p>
      ) : (
        <p className="text-body-md text-muted">Everyone sees the songs they played last here, so none can be pinned.</p>
      )}
    </Dialog>
  );
}

function BannerDialog({ banner, onClose }: { banner: Setup['banner']; onClose: () => void }) {
  const [title, setTitle] = useState(banner?.title ?? '');
  const [playlist, setPlaylist] = useState(banner?.playlist_id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const url = useObjectUrl(file);
  const image = url ?? banner?.image;
  const playlists = useQuery({
    queryKey: ['admin', 'playlists'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/playlists')),
  });
  const save = useAction(
    async () =>
      unwrap(
        api.PUT('/api/v1/admin/home/banner', {
          body: {
            title,
            playlist_id: playlist || null,
            ...(file && { image_id: await sendImage(file) }),
          },
        }),
      ),
    { success: 'The banner is on Home', onSuccess: onClose, quiet: true },
  );
  const remove = useAction(() => unwrap(api.DELETE('/api/v1/admin/home/banner')), {
    success: 'The banner is gone',
    onSuccess: onClose,
  });
  const text = problem ?? (save.isError ? problemText(save.error) : null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={banner ? 'Change banner' : 'Add banner'}
      actions={
        <>
          {banner && (
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => {
                remove.mutate();
              }}
            >
              Remove
            </Button>
          )}
          <Button
            loading={save.isPending}
            onClick={() => {
              if (!title.trim()) setProblem('Enter a title.');
              else if (!image) setProblem('Choose a picture.');
              else save.mutate();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      {text && (
        <p role="alert" className="text-body-md text-error">
          {text}
        </p>
      )}
      <FileButton
        label={image ? 'Choose another picture' : 'Choose a picture'}
        accept={IMAGE_ACCEPT}
        className="w-full rounded-panel"
        onFiles={([chosen]) => {
          if (!chosen) return;
          const found = imageProblem(chosen);
          setProblem(found);
          if (!found) setFile(chosen);
        }}
      >
        {image ? (
          <span className="block w-full">
            <BannerCard title={title || 'Title'} image={image} />
          </span>
        ) : (
          <span className="flex h-32 w-full flex-col items-center justify-center gap-1 rounded-panel border border-dashed border-control bg-bar text-label-md">
            <AddPhoto className="size-6 text-accent" />
            Choose a wide picture
          </span>
        )}
      </FileButton>
      <TextField
        label="Title"
        required
        background="bar"
        maxLength={120}
        value={title}
        onChange={(event) => {
          setProblem(null);
          setTitle(event.target.value);
        }}
      />
      <SelectField
        label="Opens"
        background="bar"
        value={playlist}
        hint="Only published playlists can be opened by listeners."
        onChange={(event) => {
          setPlaylist(event.target.value);
        }}
      >
        <option value="">Nothing</option>
        {playlists.data
          ?.filter((item) => item.is_public)
          .map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
      </SelectField>
    </Dialog>
  );
}

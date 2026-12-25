import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/choice';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { TextArea, TextField } from '@/components/ui/field';
import { Add, Disc3, Merge, Trash2 } from '@/components/ui/icons';
import { IconButton } from '@/components/ui/icon-button';
import { SearchField } from '@/components/ui/search-field';
import { useDebounced } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { count } from '@/lib/format';
import { useCan } from '../access';
import { headerButton, Loaded, Nothing, PageBody, panel, SubHeader } from '../admin-page';
import { Confirm } from '../confirm';
import { ShowMore } from '../show-more';
import { ArtworkField } from '../upload/artwork-field';
import { sendImage } from '../upload/send';
import { problemText, type Schemas, useAction } from '../use-admin';
import { usePages } from '../use-pages';

type Item = Schemas['CatalogItem'];

const kinds = [
  { value: 'artists', label: 'Artists', one: 'artist' },
  { value: 'albums', label: 'Albums', one: 'album' },
  { value: 'genres', label: 'Genres', one: 'genre' },
] as const;
type Kind = (typeof kinds)[number];

function detail(item: Item, kind: Kind['value']): string {
  const songs = count(item.song_count, 'track');
  if (kind === 'artists') return `${songs} • ${count(item.album_count ?? 0, 'album')}`;
  return kind === 'albums' ? `${item.artist ?? ''} • ${songs}` : songs;
}

function Picture({ item, kind }: { item: Item; kind: Kind['value'] }) {
  return (
    <span className={cx('shrink-0 overflow-hidden', kind === 'artists' ? 'rounded-full' : 'rounded-art')}>
      <Artwork artwork={toArtwork(item.artwork)} sizes="44px" className="size-11" />
    </span>
  );
}

export function CatalogPage() {
  const { kind: chosen } = useParams();
  const kind = kinds.find(({ value }) => value === chosen);
  return kind ? <Catalog key={kind.value} kind={kind} /> : <Navigate to="/admin/catalog/artists" replace />;
}

function Catalog({ kind }: { kind: Kind }) {
  const navigate = useNavigate();
  const canEdit = useCan('editor');
  const [text, setText] = useState('');
  const q = useDebounced(text.trim().slice(0, 100), 250);
  const [open, setOpen] = useState<{ dialog: 'edit' | 'delete'; item: Item } | { dialog: 'add' | 'merge' } | null>(
    null,
  );
  const close = () => {
    setOpen(null);
  };

  const items = usePages(['admin', 'catalog', kind.value, q], (cursor, signal) =>
    unwrap(
      api.GET('/api/v1/admin/catalog/{kind}', {
        params: {
          path: { kind: kind.value },
          query: { ...(q && { q }), ...(cursor && { cursor }) },
        },
        signal,
      }),
    ),
  );
  const remove = useAction(
    (item: Item) =>
      unwrap(
        api.DELETE('/api/v1/admin/catalog/{kind}/{item_id}', {
          params: { path: { kind: kind.value, item_id: item.id } },
        }),
      ),
    { success: (_, item) => `${item.name} deleted`, onSuccess: close },
  );
  const total = items.data?.total ?? 0;

  return (
    <>
      <SubHeader title="Catalog">
        {canEdit && (
          <button
            type="button"
            aria-label={`Add ${kind.one}`}
            className={headerButton()}
            onClick={() => {
              setOpen({ dialog: 'add' });
            }}
          >
            <Add className="size-4.5" />
            Add
          </button>
        )}
      </SubHeader>
      <PageBody gap="sm">
        <Segmented
          label="Catalog categories"
          options={kinds}
          value={kind.value}
          onChange={(value) => void navigate(`/admin/catalog/${value}`, { replace: true })}
        />
        <div className="space-y-3">
          <SearchField
            label={`Search ${kind.value}`}
            placeholder={`Search ${kind.value}...`}
            look="admin"
            value={text}
            onValueChange={setText}
            maxLength={100}
            autoComplete="off"
          />
          <div className="flex min-h-touch items-center justify-between gap-2">
            <p role="status" className="text-body-sm text-muted">
              <span className="font-semibold text-ink">{total}</span> {total === 1 ? kind.one : kind.value}{' '}
              {q ? 'found' : 'in catalog'}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setOpen({ dialog: 'merge' });
                }}
                className="flex h-11 items-center gap-1.5 rounded-full border border-raised bg-bar px-4 text-label-md transition active:scale-95 over:bg-raised"
              >
                <Merge className="size-4.5 text-accent" />
                Merge duplicates
              </button>
            )}
          </div>
        </div>
        <Loaded query={items} what={`the ${kind.value}`} rowClass="h-17">
          {({ items: list }) =>
            list.length === 0 ? (
              <EmptyState
                icon={Disc3}
                title={`No ${kind.value} ${q ? 'found' : 'yet'}`}
                message={
                  q ? 'Try another word.' : `Add the first ${kind.one} here, or in the form when you upload a song.`
                }
              />
            ) : (
              <>
                <ul aria-label={kind.label} className="grid gap-2.5 desk:grid-cols-2">
                  {list.map((item) => (
                    <li key={item.id} className={cx(panel, 'flex min-w-0 items-center justify-between gap-3 p-3')}>
                      <div className="flex min-w-0 items-center gap-3">
                        <Picture item={item} kind={kind.value} />
                        <div className="min-w-0">
                          <h2 className="truncate text-title-md">{item.name}</h2>
                          <p className="truncate text-body-sm text-muted">{detail(item, kind.value)}</p>
                        </div>
                      </div>
                      {canEdit && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => {
                              setOpen({ dialog: 'edit', item });
                            }}
                            className="h-11 rounded-full border border-raised bg-bar px-3.5 text-label-md transition active:scale-95 over:bg-raised"
                          >
                            Edit
                          </button>
                          <IconButton
                            icon={Trash2}
                            label={`Delete ${item.name}`}
                            variant="danger"
                            onClick={() => {
                              setOpen({ dialog: 'delete', item });
                            }}
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <ShowMore pages={items} />
              </>
            )
          }
        </Loaded>
      </PageBody>
      {open?.dialog === 'add' && <ItemForm kind={kind} item={null} onClose={close} />}
      {open?.dialog === 'edit' && <ItemForm kind={kind} item={open.item} onClose={close} />}
      {open?.dialog === 'merge' && <MergeDialog kind={kind} onClose={close} />}
      {open?.dialog === 'delete' && (
        <Confirm
          title={`Delete ${open.item.name}?`}
          description={
            kind.value === 'artists'
              ? 'Only artists without songs can be deleted. This can’t be undone.'
              : `Its ${count(open.item.song_count, 'song')} stay, without ${kind.value === 'albums' ? 'an album' : 'a genre'}. This can’t be undone.`
          }
          confirmLabel="Delete"
          pending={remove.isPending}
          onConfirm={() => {
            remove.mutate(open.item);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

function ItemForm({ kind, item, onClose }: { kind: Kind; item: Item | null; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [artist, setArtist] = useState(item?.artist ?? '');
  const [releaseDate, setReleaseDate] = useState(item?.release_date ?? '');
  const [bio, setBio] = useState(item?.bio ?? '');
  const [picture, setPicture] = useState<File | null>(null);
  const [checked, setChecked] = useState(false);
  const isAlbum = kind.value === 'albums';

  const save = useAction(
    async () => {
      const body = {
        name,
        ...(isAlbum && { artist, release_date: releaseDate || null }),
        ...(kind.value === 'artists' && { bio: bio.trim() || null }),
        ...(picture && { image_id: await sendImage(picture) }),
      };
      return item
        ? unwrap(
            api.PATCH('/api/v1/admin/catalog/{kind}/{item_id}', {
              params: { path: { kind: kind.value, item_id: item.id } },
              body,
            }),
          )
        : unwrap(
            api.POST('/api/v1/admin/catalog/{kind}', {
              params: { path: { kind: kind.value } },
              body,
            }),
          );
    },
    { success: `${name.trim()} is saved`, onSuccess: onClose, quiet: true },
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={item ? `Edit ${kind.one}` : `Add ${kind.one}`}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="catalog-item" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form
        id="catalog-item"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (name.trim() && (!isAlbum || artist.trim()) && !save.isPending) save.mutate();
        }}
      >
        {save.isError && (
          <p role="alert" className="text-body-md text-error">
            {problemText(save.error)}
          </p>
        )}
        <TextField
          label="Name"
          required
          background="bar"
          maxLength={kind.value === 'genres' ? 80 : 200}
          value={name}
          error={checked && !name.trim() ? 'Enter a name.' : undefined}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        {isAlbum && (
          <>
            <TextField
              label="Artist"
              required
              background="bar"
              maxLength={200}
              value={artist}
              error={checked && !artist.trim() ? 'Enter the artist.' : undefined}
              onChange={(event) => {
                setArtist(event.target.value);
              }}
            />
            <TextField
              label="Release date"
              type="date"
              background="bar"
              value={releaseDate}
              onChange={(event) => {
                setReleaseDate(event.target.value);
              }}
            />
          </>
        )}
        {kind.value === 'artists' && (
          <TextArea
            label="About"
            rows={3}
            maxLength={500}
            background="bar"
            value={bio}
            onChange={(event) => {
              setBio(event.target.value);
            }}
          />
        )}
        <ArtworkField
          title="Picture"
          file={picture}
          current={toArtwork(item?.artwork ?? null)}
          onFile={setPicture}
          disabled={save.isPending}
        />
      </form>
    </Dialog>
  );
}

function MergeDialog({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const groups = useQuery({
    queryKey: ['admin', 'catalog', kind.value, 'duplicates'],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/catalog/{kind}/duplicates', {
          params: { path: { kind: kind.value } },
        }),
      ),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Merge duplicates"
      description={`Names that look alike. Choose which ${kind.one} stays: it gets all the songs, and the others are deleted.`}
      actions={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <Loaded query={groups} what="the duplicates" rows={2} rowClass="h-24">
        {(data) =>
          data.length === 0 ? (
            <Nothing>No {kind.value} look alike.</Nothing>
          ) : (
            <div className="space-y-4">
              {data.map((items) => (
                <MergeGroup key={items.map(({ id }) => id).join()} kind={kind} items={items} />
              ))}
            </div>
          )
        }
      </Loaded>
    </Dialog>
  );
}

function MergeGroup({ kind, items }: { kind: Kind; items: Item[] }) {
  const most = items.reduce((best, item) => (item.song_count > best.song_count ? item : best), items[0] as Item);
  const [keep, setKeep] = useState(most.id);
  const merge = useAction(
    () =>
      unwrap(
        api.POST('/api/v1/admin/catalog/{kind}/merge', {
          params: { path: { kind: kind.value } },
          body: {
            keep_id: keep,
            merge_ids: items.filter(({ id }) => id !== keep).map(({ id }) => id),
          },
        }),
      ),
    { success: (item) => `Merged into ${item.name}` },
  );
  return (
    <fieldset className="rounded-panel border border-raised bg-bar p-3">
      <legend className="sr-only">Which one stays</legend>
      {items.map((item) => (
        <label key={item.id} className="flex min-h-touch cursor-pointer items-center gap-3">
          <input
            type="radio"
            name={`keep-${most.id}`}
            checked={keep === item.id}
            onChange={() => {
              setKeep(item.id);
            }}
            className="size-5 accent-accent"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-title-sm">{item.name}</span>
            <span className="block truncate text-body-sm text-muted">{detail(item, kind.value)}</span>
          </span>
          {keep === item.id && <span className="text-label-sm text-accent">Stays</span>}
        </label>
      ))}
      <div className="flex justify-end pt-2">
        <Button
          pill
          loading={merge.isPending}
          onClick={() => {
            merge.mutate();
          }}
        >
          Merge {items.length}
        </Button>
      </div>
    </fieldset>
  );
}

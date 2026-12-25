import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Badge } from '@/components/ui/badge';
import { CheckBox } from '@/components/ui/check-box';
import { Chips } from '@/components/ui/choice';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import {
  Add,
  AudioFile,
  Ellipsis,
  EyeOff,
  type IconType,
  Image,
  MusicNote,
  Pencil,
  Publish,
  RotateCw,
  SwapVert,
  Trash2,
} from '@/components/ui/icons';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { SearchField } from '@/components/ui/search-field';
import { useDebounced } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { count, formatNumber } from '@/lib/format';
import { useCan } from '../access';
import { Loaded, MainHeader, PageBody, panel } from '../admin-page';
import { Confirm } from '../confirm';
import { ShowMore } from '../show-more';
import { type Schemas, useAction } from '../use-admin';
import { usePages } from '../use-pages';
import { ChangeArtwork, ReplaceAudio } from './replace-dialogs';
import { isWorking, SongStatus } from './song-status';

type Song = Schemas['AdminSongOut'];
type Action = Schemas['BulkChange']['action'];

const filters = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'hidden', label: 'Hidden' },
] as const;
type Filter = (typeof filters)[number]['value'];

const sorts = { most_played: 'Most Played', newest: 'Newest', title: 'Title' };
type Sort = keyof typeof sorts;

const done: Record<Action, string> = {
  publish: 'published',
  hide: 'hidden',
  delete: 'deleted',
};

export function SongsPage() {
  const canEdit = useCan('editor');
  const [params, setParams] = useSearchParams();
  const text = params.get('q') ?? '';
  const show = filters.find(({ value }) => value === params.get('show'))?.value ?? 'all';
  const sort: Sort = (Object.keys(sorts) as Sort[]).find((key) => key === params.get('sort')) ?? 'most_played';
  const q = useDebounced(text.trim().slice(0, 100), 250);

  const songs = usePages(
    ['admin', 'songs', show, sort, q],
    (cursor, signal) =>
      unwrap(
        api.GET('/api/v1/admin/songs', {
          params: {
            query: {
              sort,
              ...(show !== 'all' && { publish_status: show }),
              ...(q && { q }),
              ...(cursor && { cursor }),
            },
          },
          signal,
        }),
      ),
    { every: 4000, when: (items) => items.some(isWorking) },
  );

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<
    { dialog: 'audio' | 'artwork' | 'delete'; song: Song } | { dialog: 'delete-many' } | null
  >(null);
  const items = songs.data?.items ?? [];
  // Only what is on screen can be changed, not songs that a filter took away.
  const chosen = items.filter(({ id }) => selected.has(id)).map(({ id }) => id);

  const box = useRef<HTMLDivElement>(null);
  const focusSearch = () => box.current?.querySelector('input')?.focus();
  const { state } = useLocation() as { state: { search?: boolean } | null };
  useEffect(() => {
    if (state?.search) box.current?.querySelector('input')?.focus();
  }, [state]);

  const change = (next: { q?: string; show?: Filter; sort?: Sort }) => {
    const all = { q: text, show, sort, ...next };
    setSelected(new Set());
    setParams(
      {
        ...(all.q && { q: all.q }),
        ...(all.show !== 'all' && { show: all.show }),
        ...(all.sort !== 'most_played' && { sort: all.sort }),
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const bulk = useAction(
    ({ ids, action }: { ids: string[]; action: Action }) =>
      unwrap(
        api.POST('/api/v1/admin/songs/bulk', {
          body: { song_ids: ids, action },
        }),
      ),
    {
      success: ({ changed }, { action }) => `${count(changed, 'song')} ${done[action]}`,
      onSuccess: () => {
        setSelected(new Set());
        setOpen(null);
      },
    },
  );
  const retry = useAction(
    (song: Song) =>
      unwrap(
        api.POST('/api/v1/admin/songs/{song_id}/retry', {
          params: { path: { song_id: song.id } },
        }),
      ),
    { success: 'Trying again' },
  );

  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <MainHeader
        tag={
          <Badge tone="solid" strong>
            Back to app
          </Badge>
        }
        onSearch={focusSearch}
      />
      <PageBody gap="sm">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-headline-sm">Songs</h1>
            <p role="status" className="text-body-sm text-muted">
              {songs.data
                ? `${count(songs.data.total, 'track')} ${show === 'all' && !q ? 'in catalog' : 'found'}`
                : 'Loading…'}
            </p>
          </div>
          <Menu
            trigger={
              <button
                type="button"
                aria-label={`Sort: ${sorts[sort]}`}
                className="relative flex h-10 items-center gap-1.5 rounded-full border border-raised bg-surface px-3 text-label-md transition before:absolute before:inset-x-0 before:-inset-y-1 active:scale-95 over:bg-raised"
              >
                <SwapVert className="size-4.5 text-muted" />
                {sorts[sort]}
              </button>
            }
            items={(Object.keys(sorts) as Sort[]).map((key) => ({
              label: sorts[key],
              onSelect: () => {
                change({ sort: key });
              },
            }))}
          />
        </div>
        <div ref={box}>
          <SearchField
            label="Search title or artist"
            placeholder="Search title or artist..."
            look="compact"
            value={text}
            onValueChange={(value) => {
              change({ q: value });
            }}
            maxLength={100}
            autoComplete="off"
          />
        </div>
        <div className="py-0.5">
          <Chips
            label="Filter songs"
            options={filters}
            value={show}
            onChange={(value) => {
              change({ show: value });
            }}
          />
        </div>
        {canEdit && items.length > 0 && (
          <section aria-label="Change several songs" className={cx(panel, 'space-y-3 p-3')}>
            <div className="flex items-center justify-between">
              <CheckBox
                label="Select all"
                showLabel
                checked={items.length > 0 && chosen.length === items.length}
                mixed={chosen.length > 0 && chosen.length < items.length}
                onChange={(all) => {
                  setSelected(new Set(all ? items.slice(0, 100).map(({ id }) => id) : []));
                }}
              />
              <span role="status" className="text-label-sm text-muted">
                {chosen.length} selected
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 border-t border-raised pt-1">
              <BulkButton
                icon={Publish}
                label="Publish"
                accent
                disabled={chosen.length === 0 || bulk.isPending}
                onClick={() => {
                  bulk.mutate({ ids: chosen, action: 'publish' });
                }}
              />
              <BulkButton
                icon={EyeOff}
                label="Hide"
                disabled={chosen.length === 0 || bulk.isPending}
                onClick={() => {
                  bulk.mutate({ ids: chosen, action: 'hide' });
                }}
              />
              <BulkButton
                icon={Trash2}
                label="Delete"
                danger
                disabled={chosen.length === 0 || bulk.isPending}
                onClick={() => {
                  setOpen({ dialog: 'delete-many' });
                }}
              />
            </div>
          </section>
        )}
        <Loaded query={songs} what="the songs" rowClass="h-24">
          {({ items: list }) =>
            list.length === 0 ? (
              <EmptyState
                icon={MusicNote}
                title={q || show !== 'all' ? 'No songs found' : canEdit ? 'Upload your first song' : 'No songs yet'}
                message={
                  q || show !== 'all'
                    ? 'Try another word or another filter.'
                    : 'Songs appear here as soon as they are uploaded.'
                }
                action={
                  canEdit &&
                  !q &&
                  show === 'all' && (
                    <Link to="/admin/upload" className="flex min-h-touch items-center justify-center gap-2 rounded-full bg-accent px-5 text-label-lg text-on-accent transition active:scale-95 over:opacity-90">
                      <Add className="size-5" />
                      Upload song
                    </Link>
                  )
                }
              />
            ) : (
              <>
                <ul
                  aria-label="Songs"
                  className={cx('grid gap-2.5 desk:grid-cols-2', songs.isPlaceholderData && 'opacity-60')}
                >
                  {list.map((song) => (
                    <SongRow
                      key={song.id}
                      song={song}
                      canEdit={canEdit}
                      selected={selected.has(song.id)}
                      onSelect={(on) => {
                        const next = new Set(selected);
                        if (on) next.add(song.id);
                        else next.delete(song.id);
                        setSelected(next);
                      }}
                      onOpen={(dialog) => {
                        setOpen({ dialog, song });
                      }}
                      onAction={(action) => {
                        bulk.mutate({ ids: [song.id], action });
                      }}
                      onRetry={() => {
                        retry.mutate(song);
                      }}
                    />
                  ))}
                </ul>
                <ShowMore pages={songs} />
              </>
            )
          }
        </Loaded>
      </PageBody>
      {open?.dialog === 'audio' && <ReplaceAudio song={open.song} onClose={close} />}
      {open?.dialog === 'artwork' && <ChangeArtwork song={open.song} onClose={close} />}
      {(open?.dialog === 'delete' || open?.dialog === 'delete-many') && (
        <Confirm
          title={open.dialog === 'delete' ? `Delete ${open.song.title}?` : `Delete ${count(chosen.length, 'song')}?`}
          description="The audio, its plays and its place in playlists are deleted for everyone. This can’t be undone. To take a song offline for a while, hide it."
          confirmLabel="Delete"
          pending={bulk.isPending}
          onConfirm={() => {
            bulk.mutate({
              ids: open.dialog === 'delete' ? [open.song.id] : chosen,
              action: 'delete',
            });
          }}
          onClose={close}
        />
      )}
    </>
  );
}

type BulkButtonProps = {
  icon: IconType;
  label: string;
  accent?: boolean;
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
};

function BulkButton({ icon: Icon, label, accent = false, danger = false, disabled, onClick }: BulkButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'relative flex h-10 items-center justify-center gap-1.5 rounded-art border text-label-md transition before:absolute before:inset-x-0 before:-inset-y-1 active:scale-95 disabled:cursor-default',
        danger
          ? 'border-error/40 bg-error-fill/30 text-error over:bg-error-fill/40'
          : 'border-raised bg-bar over:bg-raised',
      )}
    >
      <Icon className={cx('size-4.5', accent ? 'text-accent' : !danger && 'text-muted')} />
      {label}
    </button>
  );
}

type SongRowProps = {
  song: Song;
  canEdit: boolean;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onOpen: (dialog: 'audio' | 'artwork' | 'delete') => void;
  onAction: (action: Action) => void;
  onRetry: () => void;
};

function SongRow({ song, canEdit, selected, onSelect, onOpen, onAction, onRetry }: SongRowProps) {
  const navigate = useNavigate();
  const to = `/admin/songs/${song.id}`;
  const menu: MenuItem[] = [
    { label: 'Edit', icon: Pencil, onSelect: () => void navigate(to) },
    {
      label: 'Replace audio',
      icon: AudioFile,
      onSelect: () => {
        onOpen('audio');
      },
    },
    {
      label: 'Change artwork',
      icon: Image,
      onSelect: () => {
        onOpen('artwork');
      },
    },
    ...(song.can_retry ? [{ label: 'Prepare audio again', icon: RotateCw, onSelect: onRetry }] : []),
    song.publish_status === 'published'
      ? {
          label: 'Hide',
          icon: EyeOff,
          onSelect: () => {
            onAction('hide');
          },
        }
      : {
          label: 'Publish',
          icon: Publish,
          onSelect: () => {
            onAction('publish');
          },
        },
    'separator',
    {
      label: 'Delete',
      icon: Trash2,
      destructive: true,
      onSelect: () => {
        onOpen('delete');
      },
    },
  ];
  return (
    <li className={cx(panel, 'flex min-w-0 items-center gap-3 p-3', selected && 'border-accent')}>
      {canEdit && <CheckBox label={`Select ${song.title}`} checked={selected} onChange={onSelect} />}
      <Artwork artwork={toArtwork(song.artwork)} sizes="48px" className="size-12" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-title-md">
          {canEdit ? (
            <Link to={to} className="over:underline">
              {song.title}
            </Link>
          ) : (
            song.title
          )}
        </h2>
        <p className="truncate text-body-sm text-muted">
          {song.artist.name} • {formatNumber(song.plays)} {song.plays === 1 ? 'play' : 'plays'}
        </p>
        <div className="mt-2.5">
          <SongStatus song={song} />
        </div>
        {song.processing_status === 'failed' && song.failure_detail && (
          <p className="mt-1 text-body-sm text-error">{song.failure_detail}</p>
        )}
      </div>
      {canEdit && (
        <span className="-mr-1.5">
          <Menu trigger={<IconButton icon={Ellipsis} label={`Actions for ${song.title}`} />} items={menu} />
        </span>
      )}
    </li>
  );
}

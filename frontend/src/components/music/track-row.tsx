import {
  CircleCheck,
  Disc3,
  Download,
  Ellipsis,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Pause,
  Play,
  Share2,
  UserRound,
} from '@/components/ui/icons';
import { type MouseEvent, useRef } from 'react';
import { cx } from '@/lib/cx';
import { formatTime } from '@/lib/format';
import { IconButton } from '../ui/icon-button';
import { Menu, type MenuItem } from '../ui/menu';
import { Artwork } from './artwork';
import { NowPlayingMark } from './now-playing-mark';
import { artistNames, type PlaybackStatus, type TrackSummary } from './types';

export type TrackActions = {
  onTogglePlay: () => void;
  onToggleLike: () => void;
  onPlayNext: () => void;
  onAddToQueue: () => void;
  /** Actions left out are not shown in the menu. */
  onAddToPlaylist?: () => void;
  onToggleDownload?: () => void;
  onGoToArtist?: () => void;
  onGoToAlbum?: () => void;
  onShare?: () => void;
};

type TrackRowProps = {
  track: TrackSummary;
  actions: TrackActions;
  status?: PlaybackStatus;
  liked?: boolean;
  downloaded?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  /** Show this number instead of artwork, for album track lists. */
  number?: number;
};

/** Double-click plays with a mouse. One tap anywhere on the row plays on a touch screen. */
export function TrackRow({
  track,
  actions,
  status = 'idle',
  liked = false,
  downloaded = false,
  selected = false,
  onSelect,
  number,
}: TrackRowProps) {
  const lastPointer = useRef('mouse');
  const artists = artistNames(track.artists);
  const current = status !== 'idle';
  const playing = status === 'playing' || status === 'loading';
  const PlayIcon = playing ? Pause : Play;

  const go: MenuItem[] = [];
  if (actions.onGoToArtist) {
    go.push({ label: 'Go to artist', icon: UserRound, onSelect: actions.onGoToArtist });
  }
  if (actions.onGoToAlbum && track.album) {
    go.push({ label: 'Go to album', icon: Disc3, onSelect: actions.onGoToAlbum });
  }
  if (actions.onShare) go.push({ label: 'Share', icon: Share2, onSelect: actions.onShare });

  const items: MenuItem[] = [
    { label: 'Play next', icon: ListStart, onSelect: actions.onPlayNext, disabled: !track.available },
    { label: 'Add to queue', icon: ListEnd, onSelect: actions.onAddToQueue, disabled: !track.available },
  ];
  if (actions.onAddToPlaylist) {
    items.push({ label: 'Add to playlist', icon: ListPlus, onSelect: actions.onAddToPlaylist });
  }
  items.push({ label: liked ? 'Remove like' : 'Like', icon: Heart, onSelect: actions.onToggleLike });
  if (actions.onToggleDownload) {
    items.push({
      label: downloaded ? 'Remove download' : 'Download',
      icon: Download,
      onSelect: actions.onToggleDownload,
      disabled: !track.available && !downloaded,
    });
  }
  if (go.length > 0) items.push('separator', ...go);

  function isControl(event: MouseEvent<HTMLElement>): boolean {
    // Clicks in the open menu bubble here through React, though it renders elsewhere.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return true;
    return event.target instanceof Element && event.target.closest('button, a') !== null;
  }

  return (
    // The play button and the menu do everything the row's pointer shortcuts do.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
    <div
      data-selected={selected || undefined}
      onPointerDown={(event) => {
        lastPointer.current = event.pointerType;
      }}
      onClick={(event) => {
        if (isControl(event)) return;
        if (lastPointer.current === 'mouse') onSelect?.();
        else if (track.available) actions.onTogglePlay();
      }}
      onDoubleClick={(event) => {
        if (lastPointer.current !== 'mouse' || isControl(event) || !track.available) return;
        if (!playing) actions.onTogglePlay();
      }}
      className={cx(
        'hover-group flex items-center gap-3 rounded-panel py-1.5 pr-1 pl-1.5 transition-colors select-none over:bg-raised dense:py-1',
        (selected || current) && 'bg-raised',
        selected && 'ring-1 ring-control',
      )}
    >
      <div className="relative size-12 shrink-0 dense:size-10">
        {/* Outside the button, so its spoken name matches what is visible on it. */}
        {number !== undefined && (
          <span
            aria-hidden="true"
            className={cx(
              'pointer-events-none absolute inset-0 grid place-items-center text-body-md text-muted tabular-nums',
              track.available && 'row-over:invisible',
              current && 'invisible',
            )}
          >
            {number}
          </span>
        )}
        <button
          type="button"
          disabled={!track.available}
          onClick={actions.onTogglePlay}
          aria-label={`${playing ? 'Pause' : 'Play'} ${track.title} by ${artists}`}
          className="relative size-full rounded-art"
        >
          {number === undefined && (
            <Artwork
              artwork={track.artwork}
              sizes="48px"
              className={cx('size-full', !track.available && 'opacity-45')}
            />
          )}
          {current && (
            <span className="absolute inset-0 grid place-items-center row-over:invisible">
              <NowPlayingMark status={status} />
            </span>
          )}
          {track.available && (
            <span
              aria-hidden="true"
              className={cx(
                'invisible absolute inset-0 grid place-items-center rounded-art row-over:visible',
                number === undefined ? 'bg-scrim text-ink' : 'text-ink',
              )}
            >
              <PlayIcon className="size-5" filled />
            </span>
          )}
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className={cx('truncate font-semibold dense:text-body-md', !track.available && 'text-muted')}>
          {track.title}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-body-md text-muted">
          {track.explicit && (
            <span className="grid size-4 shrink-0 place-items-center rounded-[3px] bg-control/40 text-[0.625rem] font-bold text-ink">
              <span aria-hidden="true">E</span>
              <span className="sr-only">Explicit</span>
            </span>
          )}
          {downloaded && (
            <span role="img" aria-label="Downloaded" className="shrink-0 text-ink">
              <CircleCheck className="size-4" />
            </span>
          )}
          <span className="truncate">{track.available ? artists : `Unavailable · ${artists}`}</span>
        </div>
      </div>

      {/* A numbered list belongs to one album, so its name would only repeat. */}
      {track.album && number === undefined && (
        <div className="hidden w-1/4 min-w-0 truncate text-body-md text-muted tablet:block">
          {track.album.name}
        </div>
      )}
      {/* On phones a like is made from the menu, which leaves room for the title. */}
      <span
        className={cx(
          'transition-opacity',
          !liked && 'hidden tablet:block dense:opacity-0 dense:row-over:opacity-100',
        )}
      >
        <IconButton
          icon={Heart}
          label={liked ? 'Remove like' : 'Like'}
          pressed={liked}
          filled={liked}
          onClick={actions.onToggleLike}
        />
      </span>
      <span className="hidden w-14 text-right text-body-md text-muted tabular-nums tablet:block">
        {formatTime(track.durationMs)}
      </span>
      <Menu
        trigger={<IconButton icon={Ellipsis} label={`More for ${track.title}`} />}
        items={items}
      />
    </div>
  );
}

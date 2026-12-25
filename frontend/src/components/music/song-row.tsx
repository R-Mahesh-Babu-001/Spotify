import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { Bars, DownloadDone, Heart, LoaderCircle } from '@/components/ui/icons';
import { cx } from '@/lib/cx';
import { formatTime } from '@/lib/format';
import { Artwork } from './artwork';
import { artistNames, type PlaybackStatus, type TrackSummary } from './types';

type SongRowProps = {
  track: TrackSummary;
  /** Anything but `idle` marks the current song. */
  status?: PlaybackStatus;
  liked: boolean;
  /** Is on this device and plays without internet. */
  downloaded?: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  /** Usually a menu button. */
  menu?: ReactNode;
};

export function SongRow({ track, status = 'idle', liked, downloaded = false, onPlay, onToggleLike, menu }: SongRowProps) {
  const current = status !== 'idle';
  const Mark = status === 'loading' ? LoaderCircle : Bars;
  return (
    <div
      className={cx(
        '-mx-2 flex min-h-14 items-center gap-3 rounded-art px-2 py-2 transition-colors over:bg-surface',
        current && 'bg-surface',
      )}
    >
      <button
        type="button"
        disabled={!track.available}
        aria-current={current ? 'true' : undefined}
        onClick={onPlay}
        className="relative flex min-w-0 flex-1 items-center gap-3 rounded-art text-left disabled:cursor-default disabled:opacity-45"
      >
        <Artwork artwork={track.artwork} sizes="48px" className="size-12" />
        <span className="min-w-0 flex-1">
          <span className="sr-only">{status === 'playing' ? 'Pause ' : 'Play '}</span>
          <span className="flex items-center gap-1.5">
            {current && (
              <Mark className={cx('size-4 shrink-0 text-accent', status === 'loading' && 'animate-spin')} />
            )}
            <span className={cx('truncate text-title-md', current && 'text-accent')}>{track.title}</span>
            {track.explicit && (
              <span className="grid size-4 shrink-0 place-items-center rounded-sm bg-highest text-label-sm">
                <span aria-hidden="true">E</span>
                <span className="sr-only">Explicit</span>
              </span>
            )}
          </span>
          <span className="block truncate text-body-sm text-muted">
            {downloaded && (
              <>
                <DownloadDone className="mr-1 inline size-4 align-text-bottom text-accent" />
                <span className="sr-only">Downloaded, </span>
              </>
            )}
            {track.available
              ? `${artistNames(track.artists)} • ${formatTime(track.durationMs)}`
              : 'Not available any more'}
          </span>
        </span>
      </button>
      <span className="flex shrink-0">
        <IconButton
          icon={Heart}
          label={liked ? `Remove like from ${track.title}` : `Like ${track.title}`}
          pressed={liked}
          filled={liked}
          onClick={onToggleLike}
        />
      </span>
      {menu}
    </div>
  );
}

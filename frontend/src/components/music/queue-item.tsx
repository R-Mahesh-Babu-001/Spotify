import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, X } from '@/components/ui/icons';
import { cx } from '@/lib/cx';
import { IconButton } from '../ui/icon-button';
import { Artwork } from './artwork';
import { NowPlayingMark } from './now-playing-mark';
import { artistNames, type PlaybackStatus, type TrackSummary } from './types';

type QueueItemProps = {
  /** Unique per entry, because one track can be queued twice. */
  entryId: string;
  track: TrackSummary;
  status?: PlaybackStatus;
  onPlay: () => void;
  /** Leave out for the current song, which cannot be removed. */
  onRemove?: (() => void) | undefined;
};

/** Use inside a dnd-kit SortableContext. The handle also works with Space and the arrow keys. */
export function QueueItem({ entryId, track, status = 'idle', onPlay, onRemove }: QueueItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entryId,
  });
  const artists = artistNames(track.artists);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx(
        'relative flex items-center rounded-panel over:bg-raised',
        (status !== 'idle' || isDragging) && 'bg-raised',
        isDragging && 'z-10 ring-1 ring-control',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${track.title}`}
        className="grid h-touch w-8 shrink-0 cursor-grab touch-none place-items-center rounded-art text-muted active:cursor-grabbing over:text-ink"
      >
        <GripVertical className="size-4" />
      </button>
      <button
        type="button"
        onClick={onPlay}
        aria-current={status === 'idle' ? undefined : 'true'}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-art py-1.5 text-left"
      >
        <span className="relative size-10 shrink-0">
          <Artwork artwork={track.artwork} sizes="40px" />
          {status !== 'idle' && (
            <span className="absolute inset-0 grid place-items-center">
              <NowPlayingMark status={status} />
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className="sr-only">Play </span>
          <span className="block truncate text-body-md font-semibold">{track.title}</span>
          <span className="block truncate text-body-md text-muted">{artists}</span>
        </span>
      </button>
      {onRemove && (
        <IconButton icon={X} label={`Remove ${track.title} from queue`} onClick={onRemove} />
      )}
    </li>
  );
}

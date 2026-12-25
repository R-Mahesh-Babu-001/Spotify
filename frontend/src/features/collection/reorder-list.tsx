import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Artwork } from '@/components/music/artwork';
import { artistNames, type TrackSummary } from '@/components/music/types';
import { IconButton } from '@/components/ui/icon-button';
import { GripVertical, X } from '@/components/ui/icons';
import { cx } from '@/lib/cx';

type ReorderListProps = {
  songs: readonly TrackSummary[];
  onMove: (from: number, to: number) => void;
  onRemove: (track: TrackSummary, index: number) => void;
};

/** Edit mode of a playlist. Handles work by dragging, or with Space and the arrow keys. */
export function ReorderList({ songs, onMove, onRemove }: ReorderListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = songs.map((song) => song.id);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul aria-label="Songs in order" className="flex flex-col gap-1">
          {songs.map((track, index) => (
            <Item
              key={track.id}
              track={track}
              onRemove={() => {
                onRemove(track, index);
              }}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function Item({ track, onRemove }: { track: TrackSummary; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: track.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx('relative -mx-2 flex items-center gap-3 rounded-art px-2 py-2', isDragging && 'z-10 bg-raised')}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${track.title}`}
        className="-mx-2 grid size-touch shrink-0 cursor-grab touch-none place-items-center rounded-full text-muted active:cursor-grabbing over:text-ink"
      >
        <GripVertical />
      </button>
      <Artwork artwork={track.artwork} sizes="48px" className="size-12" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-title-md">{track.title}</span>
        <span className="block truncate text-body-sm text-muted">{artistNames(track.artists)}</span>
      </span>
      <IconButton icon={X} label={`Remove ${track.title}`} onClick={onRemove} />
    </li>
  );
}

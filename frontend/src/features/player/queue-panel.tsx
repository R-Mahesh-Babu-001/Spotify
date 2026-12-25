import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { QueueItem } from '@/components/music/queue-item';
import { Button } from '@/components/ui/button';
import { showToast } from '@/components/ui/toast-store';
import { count } from '@/lib/format';
import { player } from './player-engine';
import { type QueueEntry, usePlayerStore } from './player-store';

/** The current song and what follows. Songs already played are left out. */
export function QueuePanel() {
  const queue = usePlayerStore((state) => state.queue);
  const index = usePlayerStore((state) => state.index);
  const status = usePlayerStore((state) => state.status);
  const upcoming = queue.slice(index);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function remove(entry: QueueEntry) {
    const undo = player.removeEntry(entry.entryId);
    showToast({ message: `Removed ${entry.track.title}`, action: { label: 'Undo', onClick: undo } });
  }

  function clear() {
    const undo = player.clearUpcoming();
    showToast({ message: 'Cleared the queue', action: { label: 'Undo', onClick: undo } });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) player.moveEntry(String(active.id), String(over.id));
      }}
    >
      {upcoming.length > 1 && (
        <div className="flex items-center justify-between pb-1">
          <p className="text-body-sm text-muted">{count(upcoming.length - 1, 'song')} after this one</p>
          <Button variant="quiet" onClick={clear}>
            Clear
          </Button>
        </div>
      )}
      <SortableContext items={upcoming.map((entry) => entry.entryId)} strategy={verticalListSortingStrategy}>
        <ul aria-label="Queue">
          {upcoming.map((entry, position) => (
            <QueueItem
              key={entry.entryId}
              entryId={entry.entryId}
              track={entry.track}
              status={position === 0 ? status : 'idle'}
              onPlay={() => {
                if (position === 0) player.toggle();
                else player.playEntry(entry.entryId);
              }}
              onRemove={
                position === 0
                  ? undefined
                  : () => {
                      remove(entry);
                    }
              }
            />
          ))}
        </ul>
      </SortableContext>
      {upcoming.length === 1 && (
        <p className="p-3 text-body-md text-muted">
          This is the last song. Add more from any song’s menu.
        </p>
      )}
    </DndContext>
  );
}

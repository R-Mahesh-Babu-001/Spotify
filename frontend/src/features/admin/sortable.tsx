import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';
import { GripVertical } from '@/components/ui/icons';
import { cx } from '@/lib/cx';

type SortableProps<T> = {
  label: string;
  items: readonly T[];
  idOf: (item: T) => string;
  nameOf: (item: T) => string;
  onReorder: (items: T[]) => void;
  disabled?: boolean;
  itemClass: string;
  /** The space between items. */
  gap?: 'md' | 'lg';
  handleClass: string;
  /** What comes after the handle. */
  children: (item: T) => ReactNode;
};

/** A list in an order of your own: drag the handles, or use Space and the arrow keys. */
export function Sortable<T>({
  label,
  items,
  idOf,
  nameOf,
  onReorder,
  disabled = false,
  itemClass,
  gap = 'md',
  handleClass,
  children,
}: SortableProps<T>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = items.map(idOf);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) {
          onReorder(arrayMove([...items], ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
        }
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={disabled}>
        <ul aria-label={label} className={cx('flex flex-col', gap === 'md' ? 'gap-2' : 'gap-2.5')}>
          {items.map((item) => (
            <Row
              key={idOf(item)}
              id={idOf(item)}
              name={nameOf(item)}
              disabled={disabled}
              className={itemClass}
              handleClass={handleClass}
            >
              {children(item)}
            </Row>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

type RowProps = {
  id: string;
  name: string;
  disabled: boolean;
  className: string;
  handleClass: string;
  children: ReactNode;
};

function Row({ id, name, disabled, className, handleClass, children }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx('relative flex items-center', className, isDragging && 'z-10 border-accent')}
    >
      {!disabled && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Move ${name}`}
          className={cx(
            'grid h-11 shrink-0 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing over:text-ink',
            handleClass,
          )}
        >
          <GripVertical />
        </button>
      )}
      {children}
    </li>
  );
}

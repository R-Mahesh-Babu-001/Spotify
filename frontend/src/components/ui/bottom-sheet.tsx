import { X } from '@/components/ui/icons';
import { Dialog as Radix } from 'radix-ui';
import { type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { focusPanel, overlayClass } from './dialog';
import { IconButton } from './icon-button';
import { ToastRegion } from './toast';

type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
};

const CLOSE_AFTER_PX = 96;

/** A panel from the bottom edge. Close it with Escape, the button, or by swiping its header down. */
export function BottomSheet({ open, onOpenChange, title, children }: BottomSheetProps) {
  const startY = useRef<number | null>(null);
  const [offset, setOffset] = useState(0);
  const dragging = offset > 0;

  function endDrag(event: PointerEvent, cancelled: boolean) {
    if (startY.current === null) return;
    const distance = event.clientY - startY.current;
    startY.current = null;
    setOffset(0);
    if (!cancelled && distance > CLOSE_AFTER_PX) onOpenChange(false);
  }

  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className={overlayClass} />
        <Radix.Content
          aria-describedby={undefined}
          onOpenAutoFocus={focusPanel}
          style={dragging ? { translate: `0 ${String(offset)}px` } : undefined}
          className={cx(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-xl animate-sheet-in flex-col rounded-t-panel bg-surface pb-[env(safe-area-inset-bottom)] outline-none data-[state=closed]:animate-sheet-out',
            !dragging && 'transition-[translate]',
          )}
        >
          <div
            className="touch-none px-4 pt-2"
            onPointerDown={(event) => {
              // Let the close button receive its own click.
              if (event.target instanceof Element && event.target.closest('button')) return;
              startY.current = event.clientY;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (startY.current !== null) setOffset(Math.max(0, event.clientY - startY.current));
            }}
            onPointerUp={(event) => {
              endDrag(event, false);
            }}
            onPointerCancel={(event) => {
              endDrag(event, true);
            }}
          >
            <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-control" />
            <div className="flex min-h-14 items-center justify-between">
              <Radix.Title className="text-headline-sm font-semibold">{title}</Radix.Title>
              <Radix.Close asChild>
                <IconButton icon={X} label="Close" className="-mr-2" />
              </Radix.Close>
            </div>
          </div>
          <div className="overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
          <ToastRegion />
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

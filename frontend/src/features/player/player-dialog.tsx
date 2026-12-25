import { Dialog } from 'radix-ui';
import { type PointerEvent, useRef, useState } from 'react';
import type { TrackSummary } from '@/components/music/types';
import { focusPanel, overlayClass } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { ChevronDown } from '@/components/ui/icons';
import { cx } from '@/lib/cx';
import { NowPlaying } from './now-playing';

const SWIPE_PX = 80;

type PlayerDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; track: TrackSummary };

/** The full player: the whole screen on phones, a panel on the right on wider screens. */
export function PlayerDialog({ open, onOpenChange, track }: PlayerDialogProps) {
  const [offset, setOffset] = useState(0);
  const startY = useRef<number | null>(null);

  function endSwipe(event: PointerEvent, cancelled: boolean) {
    const distance = startY.current === null ? 0 : event.clientY - startY.current;
    startY.current = null;
    setOffset(0);
    if (!cancelled && distance > SWIPE_PX) onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={focusPanel}
          style={{ translate: `0 ${String(offset)}px` }}
          className={cx(
            'fixed inset-0 z-50 flex animate-sheet-in flex-col overflow-y-auto overscroll-contain bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] outline-none data-[state=closed]:animate-sheet-out tablet:left-auto tablet:w-105',
            offset === 0 && 'transition-[translate]',
          )}
        >
          <div
            className="flex touch-none items-center gap-2 px-2 py-1"
            onPointerDown={(event) => {
              if (event.target instanceof Element && event.target.closest('button')) return;
              startY.current = event.clientY;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (startY.current !== null) setOffset(Math.max(0, event.clientY - startY.current));
            }}
            onPointerUp={(event) => {
              endSwipe(event, false);
            }}
            onPointerCancel={(event) => {
              endSwipe(event, true);
            }}
          >
            <Dialog.Close asChild>
              <IconButton icon={ChevronDown} label="Close player" variant="plain" />
            </Dialog.Close>
            <Dialog.Title className="flex-1 truncate pr-11 text-center text-title-sm">Now playing</Dialog.Title>
          </div>
          <div className="px-4 pb-6">
            <NowPlaying track={track} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

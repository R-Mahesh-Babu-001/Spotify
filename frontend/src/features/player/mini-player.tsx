import { ChevronDown } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type PointerEvent, useRef, useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { tintStyle } from '@/components/music/tint';
import { artistNames } from '@/components/music/types';
import { focusPanel, overlayClass } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { cx } from '@/lib/cx';
import { NowPlaying } from './now-playing';
import { NextButton, PlayPauseButton, ProgressLine } from './player-parts';
import { selectTrack, usePlayerStore } from './player-store';

const SWIPE_PX = 80;

/** The compact bar on phones and tablets. Opens the full player by tap or swipe up. */
export function MiniPlayer() {
  const track = usePlayerStore(selectTrack);
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const startY = useRef<number | null>(null);
  const barStartY = useRef<number | null>(null);

  if (!track) return null;

  const close = () => {
    setOpen(false);
  };

  function endSwipe(event: PointerEvent, cancelled: boolean) {
    const distance = startY.current === null ? 0 : event.clientY - startY.current;
    startY.current = null;
    setOffset(0);
    if (!cancelled && distance > SWIPE_PX) close();
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <section
        aria-label="Now playing"
        style={tintStyle(track.artwork?.tint)}
        className="bg-surface bg-tint"
        onPointerDown={(event) => {
          barStartY.current = event.clientY;
        }}
        onPointerUp={(event) => {
          if (barStartY.current !== null && barStartY.current - event.clientY > 30) setOpen(true);
          barStartY.current = null;
        }}
      >
        <ProgressLine />
        <div className="flex h-16 items-center gap-1 pr-2 pl-2 tablet:h-18 tablet:px-4">
          <Dialog.Trigger className="flex min-w-0 flex-1 touch-none items-center gap-3 rounded-art text-left">
            <Artwork artwork={track.artwork} sizes="56px" className="w-12 tablet:w-14" />
            <span className="min-w-0">
              <span className="sr-only">Open player: </span>
              <span className="block truncate font-semibold">{track.title}</span>
              <span className="block truncate text-sm text-muted">{artistNames(track.artists)}</span>
            </span>
          </Dialog.Trigger>
          <PlayPauseButton />
          <NextButton />
        </div>
      </section>

      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={focusPanel}
          style={{ ...tintStyle(track.artwork?.tint), translate: `0 ${String(offset)}px` }}
          className={cx(
            'fixed inset-0 z-50 flex animate-sheet-in flex-col overflow-y-auto overscroll-contain bg-surface bg-tint-fade pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] outline-none data-[state=closed]:animate-sheet-out tablet:left-auto tablet:w-105',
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
              <IconButton icon={ChevronDown} label="Close player" />
            </Dialog.Close>
            <Dialog.Title className="flex-1 truncate pr-11 text-center text-sm font-semibold">
              {track.album?.name ?? 'Now playing'}
            </Dialog.Title>
          </div>
          <div className="px-5 pb-6">
            <NowPlaying track={track} onNavigate={close} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

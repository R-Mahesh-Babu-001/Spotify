import { useRef, useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { artistNames } from '@/components/music/types';
import { PlayerDialog } from './player-dialog';
import { NextButton, PlayPauseButton, ProgressLine } from './player-parts';
import { selectTrack, usePlayerStore } from './player-store';

/** Sits above the bottom navigation. Opens the full player by tap or swipe up. */
export function MiniPlayer() {
  const track = usePlayerStore(selectTrack);
  const [open, setOpen] = useState(false);
  const startY = useRef<number | null>(null);

  if (!track) return null;

  return (
    <section
      aria-label="Now playing"
      className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 bg-canvas px-2 pb-1"
      onPointerDown={(event) => {
        startY.current = event.clientY;
      }}
      onPointerUp={(event) => {
        if (startY.current !== null && startY.current - event.clientY > 30) setOpen(true);
        startY.current = null;
      }}
    >
      <div className="overflow-hidden rounded-panel bg-raised">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <button
            type="button"
                        onClick={() => {
              setOpen(true);
            }}
            className="relative flex min-h-touch min-w-0 flex-1 touch-none items-center gap-3 rounded-art text-left"
          >
            <Artwork artwork={track.artwork} sizes="40px" className="size-10" />
            <span className="min-w-0">
              <span className="sr-only">Open player: </span>
              <span className="block truncate text-title-sm">{track.title}</span>
              <span className="block truncate text-body-sm text-muted">{artistNames(track.artists)}</span>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <PlayPauseButton plain />
            <NextButton plain />
          </div>
        </div>
        <ProgressLine />
      </div>
      <PlayerDialog open={open} onOpenChange={setOpen} track={track} />
    </section>
  );
}

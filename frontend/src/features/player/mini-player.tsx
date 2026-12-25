import { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { artistNames } from '@/components/music/types';
import { NextButton, PlayPauseButton, ProgressLine } from './player-parts';
import { PlayerNotice } from './player-notice';
import { selectTrack, usePlayerStore } from './player-store';

const OPEN_AFTER_PX = 30;

/** Sits above the bottom navigation. Opens the full player by tap or swipe up. */
export function MiniPlayer() {
  const track = usePlayerStore(selectTrack);
  const navigate = useNavigate();
  const startY = useRef<number | null>(null);

  if (!track) return null;

  return (
    <section
      aria-label="Now playing"
      className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 touch-none bg-canvas px-2 pb-2"
      onPointerDown={(event) => {
        startY.current = event.clientY;
      }}
      onPointerUp={(event) => {
        if (startY.current !== null && startY.current - event.clientY > OPEN_AFTER_PX) void navigate('/now-playing');
        startY.current = null;
      }}
    >
      <div className="overflow-hidden rounded-panel bg-raised">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <Link
            to="/now-playing"
            draggable={false}
            className="relative flex min-h-touch min-w-0 flex-1 items-center gap-3 rounded-art"
          >
            <Artwork artwork={track.artwork} sizes="40px" className="size-10" />
            <span className="min-w-0">
              <span className="sr-only">Open player: </span>
              <span className="block truncate text-title-sm">{track.title}</span>
              <span className="block truncate text-body-sm text-muted">
                <PlayerNotice>{artistNames(track.artists)}</PlayerNotice>
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <PlayPauseButton plain />
            <NextButton />
          </div>
        </div>
        <ProgressLine />
      </div>
    </section>
  );
}

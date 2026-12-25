import { Link, useLocation, useNavigate } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { artistNames } from '@/components/music/types';
import { IconButton } from '@/components/ui/icon-button';
import { Queue } from '@/components/ui/icons';
import { useGoBack } from '@/hooks/use-go-back';
import { PlayerNotice } from './player-notice';
import { SeekBar, TransportControls, VolumeControl } from './player-parts';
import { selectTrack, usePlayerStore } from './player-store';

/** The full-width player on wide screens. */
export function PlayerBar() {
  const track = usePlayerStore(selectTrack);
  const open = useLocation().pathname === '/now-playing';
  const navigate = useNavigate();
  const goBack = useGoBack();

  return (
    <section
      aria-label="Now playing"
      className="fixed inset-x-0 bottom-0 z-30 grid h-26 grid-cols-[1fr_minmax(0,2fr)_1fr] items-center gap-6 bg-bar px-4"
    >
      {track ? (
        <>
          <Link
            to="/now-playing"
            className="relative flex min-w-0 items-center gap-3 rounded-panel p-1.5 over:bg-raised"
          >
            <Artwork artwork={track.artwork} sizes="56px" className="size-14" />
            <span className="min-w-0">
              <span className="sr-only">Open player: </span>
              <span className="block truncate text-title-md">{track.title}</span>
              <span className="block truncate text-body-sm text-muted">
                <PlayerNotice>{artistNames(track.artists)}</PlayerNotice>
              </span>
            </span>
          </Link>
          <div className="mx-auto w-full max-w-xl">
            <TransportControls compact />
            <SeekBar inline />
          </div>
          <div className="flex items-center justify-end gap-2">
            <div className="max-w-40 flex-1">
              <VolumeControl />
            </div>
            <IconButton
              icon={Queue}
              label="Queue and lyrics"
              pressed={open}
              onClick={() => {
                if (open) goBack();
                else void navigate('/now-playing');
              }}
            />
          </div>
        </>
      ) : (
        <p className="col-span-3 text-center text-body-md text-muted">Choose a song to start listening.</p>
      )}
    </section>
  );
}

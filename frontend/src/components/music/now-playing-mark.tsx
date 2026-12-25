import { LoaderCircle } from '@/components/ui/icons';
import type { PlaybackStatus } from './types';

/** Marigold tile that marks the current track. The bars move only while it plays. */
export function NowPlayingMark({ status }: { status: Exclude<PlaybackStatus, 'idle'> }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 place-items-center rounded-art bg-accent text-on-accent"
    >
      {status === 'loading' ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : (
        <span className="flex h-3.5 items-center gap-0.5">
          {[0.5, 1, 0.7].map((height, index) => (
            <span
              key={height}
              className={`w-0.75 rounded-full bg-current ${status === 'playing' ? 'animate-level' : ''}`}
              style={{
                height: `${String(height * 100)}%`,
                animationDelay: `${String(index * -300)}ms`,
              }}
            />
          ))}
        </span>
      )}
    </span>
  );
}

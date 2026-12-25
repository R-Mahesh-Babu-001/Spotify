import { cx } from '@/lib/cx';
import { Artwork } from './artwork';
import type { ArtworkSource } from './types';

type CoverCardProps = {
  title: string;
  subtitle: string;
  artwork: ArtworkSource | null;
  onPlay: () => void;
  /** Fills its grid cell instead of keeping the width it has in a row. */
  fluid?: boolean;
};

export function CoverCard({ title, subtitle, artwork, onPlay, fluid = false }: CoverCardProps) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className={cx(
        'relative flex shrink-0 flex-col gap-2.5 rounded-panel bg-surface p-3 text-left transition active:scale-95 over:bg-raised',
        fluid ? 'w-full' : 'w-36 desk:w-44',
      )}
    >
      <Artwork artwork={artwork} sizes="(min-width: 64rem) 152px, 120px" className="w-full" />
      <span className="block w-full">
        <span className="sr-only">Play </span>
        <span className="block truncate text-title-md">{title}</span>
        <span className="block truncate text-body-sm text-muted">{subtitle}</span>
      </span>
    </button>
  );
}

import { Artwork } from './artwork';
import type { ArtworkSource } from './types';

type ShortcutTileProps = { title: string; artwork: ArtworkSource | null; onPlay: () => void };

/** A small tile to continue with something played recently. */
export function ShortcutTile({ title, artwork, onPlay }: ShortcutTileProps) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className="relative flex min-h-14 items-center gap-2.5 rounded-panel bg-surface p-1.5 text-left transition active:scale-95 over:bg-raised"
    >
      <Artwork artwork={artwork} sizes="44px" className="size-11" />
      <span className="sr-only">Play </span>
      <span className="line-clamp-2 text-title-sm">{title}</span>
    </button>
  );
}

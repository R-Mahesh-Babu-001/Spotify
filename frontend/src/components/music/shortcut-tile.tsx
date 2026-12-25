import { type Action, Press } from '@/components/ui/press';
import { Artwork } from './artwork';
import type { ArtworkSource } from './types';

type ShortcutTileProps = { title: string; artwork: ArtworkSource | null; action: Action };

/** A small tile to continue with something played recently. */
export function ShortcutTile({ title, artwork, action }: ShortcutTileProps) {
  return (
    <Press
      action={action}
      className="relative flex min-h-14 items-center gap-2.5 rounded-panel bg-surface p-1.5 text-left transition active:scale-95 over:bg-raised"
    >
      <Artwork artwork={artwork} sizes="44px" className="size-11" />
      {typeof action !== 'string' && <span className="sr-only">Play </span>}
      <span className="line-clamp-2 text-title-sm">{title}</span>
    </Press>
  );
}

import { Pause, Play } from 'lucide-react';
import { Link } from 'react-router';
import { cx } from '@/lib/cx';
import { Artwork } from './artwork';
import type { ArtworkSource } from './types';

const TILE_SIZES = '(min-width: 75rem) 200px, (min-width: 48rem) 25vw, 45vw';

type PlayProps = { playing?: boolean; onTogglePlay: () => void };

function TilePlayButton({ name, playing = false, onTogglePlay }: PlayProps & { name: string }) {
  const Icon = playing ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={`${playing ? 'Pause' : 'Play'} ${name}`}
      onClick={onTogglePlay}
      className={cx(
        'absolute right-2 bottom-2 grid size-touch place-items-center rounded-panel transition',
        playing
          ? 'bg-accent text-on-accent'
          : 'bg-scrim text-on-scrim dense:opacity-0 dense:row-over:opacity-100',
      )}
    >
      <Icon aria-hidden="true" className="size-5" fill="currentColor" strokeWidth={1} />
    </button>
  );
}

function TileText({ title, detail }: { title: string; detail: string }) {
  return (
    <span className="block pt-2">
      <span className="line-clamp-2 font-semibold row-over:underline break-words dense:text-sm">{title}</span>
      <span className="block truncate text-sm text-muted">{detail}</span>
    </span>
  );
}

type AlbumTileProps = PlayProps & {
  to: string;
  title: string;
  artist: string;
  year: number | null;
  artwork: ArtworkSource | null;
};

export function AlbumTile({ to, title, artist, year, artwork, ...play }: AlbumTileProps) {
  return (
    <article className="hover-group min-w-0">
      <div className="relative">
        <Link to={to} tabIndex={-1} aria-hidden="true">
          <Artwork artwork={artwork} sizes={TILE_SIZES} />
        </Link>
        <TilePlayButton name={title} {...play} />
      </div>
      <Link to={to} className="block rounded-art">
        <TileText title={title} detail={year === null ? artist : `${artist} · ${String(year)}`} />
      </Link>
    </article>
  );
}

type ArtistTileProps = { to: string; name: string; detail: string; image: ArtworkSource | null };

/** Portrait format, so artists and albums can be told apart at a glance. */
export function ArtistTile({ to, name, detail, image }: ArtistTileProps) {
  return (
    <Link to={to} className="hover-group block min-w-0 rounded-art">
      <Artwork artwork={image} shape="portrait" sizes={TILE_SIZES} />
      <TileText title={name} detail={detail} />
    </Link>
  );
}

/** Up to four covers side by side, like spines on a shelf. */
export function PlaylistCover({ covers }: { covers: readonly (ArtworkSource | null)[] }) {
  const spines = covers.slice(0, 4);
  if (spines.length < 2) return <Artwork artwork={spines[0] ?? null} sizes={TILE_SIZES} />;
  return (
    <div className="flex aspect-square gap-0.5 overflow-hidden rounded-art bg-canvas">
      {spines.map((cover, index) => (
        <div key={`${String(index)}-${cover?.src ?? ''}`} className="relative h-full min-w-0 flex-1 overflow-hidden">
          <Artwork
            artwork={cover}
            sizes={TILE_SIZES}
            className="absolute left-1/2 h-full max-w-none -translate-x-1/2 rounded-none"
          />
        </div>
      ))}
    </div>
  );
}

type PlaylistTileProps = PlayProps & {
  to: string;
  title: string;
  trackCount: number;
  covers: readonly (ArtworkSource | null)[];
};

export function PlaylistTile({ to, title, trackCount, covers, ...play }: PlaylistTileProps) {
  const detail =
    trackCount === 0 ? 'No songs yet' : `${String(trackCount)} ${trackCount === 1 ? 'song' : 'songs'}`;
  return (
    <article className="hover-group min-w-0">
      <div className="relative">
        <Link to={to} tabIndex={-1} aria-hidden="true">
          <PlaylistCover covers={covers} />
        </Link>
        {trackCount > 0 && <TilePlayButton name={title} {...play} />}
      </div>
      <Link to={to} className="block rounded-art">
        <TileText title={title} detail={detail} />
      </Link>
    </article>
  );
}

import { Link } from 'react-router';
import type { ArtworkSource } from './types';

type GenreTileProps = { to: string; name: string; artwork: ArtworkSource | null };

export function GenreTile({ to, name, artwork }: GenreTileProps) {
  return (
    <Link
      to={to}
      className="hover-group relative flex h-24 items-start overflow-hidden rounded-panel border border-raised bg-surface p-3 transition active:scale-95 over:bg-bar"
    >
      <span className="z-10 truncate text-title-md">{name}</span>
      {artwork && (
        <img
          src={artwork.src}
          srcSet={artwork.srcSet}
          sizes="56px"
          alt=""
          loading="lazy"
          className="absolute -right-1 -bottom-1 size-14 rotate-12 rounded-art object-cover opacity-85 transition-opacity row-over:opacity-100"
        />
      )}
    </Link>
  );
}

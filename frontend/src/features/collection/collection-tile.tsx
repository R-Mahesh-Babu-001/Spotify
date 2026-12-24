import { AlbumTile, PlaylistTile } from '@/components/music/tiles';
import type { Collection } from '@/lib/catalog';
import { useCollectionPlayer } from './use-collection-player';

export function CollectionTile({ collection }: { collection: Collection }) {
  const { playing, toggle } = useCollectionPlayer(collection);
  const { id, kind, title, subtitle, year, covers, trackIds } = collection;
  if (kind === 'playlist') {
    return (
      <PlaylistTile
        to={`/playlist/${id}`}
        title={title}
        trackCount={trackIds.length}
        covers={covers}
        playing={playing}
        onTogglePlay={toggle}
      />
    );
  }
  return (
    <AlbumTile
      to={`/album/${id}`}
      title={title}
      artist={subtitle}
      year={year}
      artwork={covers[0] ?? null}
      playing={playing}
      onTogglePlay={toggle}
    />
  );
}

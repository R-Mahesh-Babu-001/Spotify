import { SongRow } from '@/components/music/song-row';
import type { TrackSummary } from '@/components/music/types';
import type { MenuItem } from '@/components/ui/menu';
import { useDownloads } from '@/features/downloads/manager';
import { player } from '@/features/player/player-engine';
import { type PlaySource, usePlayerStore, useTrackStatus } from '@/features/player/player-store';
import { useIsLiked, useToggleLike } from './likes';
import { SongMenu } from './song-menu';

type SongListProps = {
  label: string;
  songs: readonly TrackSummary[];
  source: PlaySource;
  /** Hears about a song that was started from this list. */
  onPlay?: (track: TrackSummary) => void;
  menuFor?: (track: TrackSummary, index: number) => readonly MenuItem[];
};

/** Songs that play as one queue. Rows outside the screen cost almost nothing to draw. */
export function SongList({ label, songs, source, onPlay, menuFor }: SongListProps) {
  return (
    <ul aria-label={label} className="flex flex-col gap-1">
      {songs.map((track, index) => (
        <li key={track.id} className="[contain-intrinsic-size:auto_4rem] [content-visibility:auto] [overflow-clip-margin:1rem]">
          <Row
            track={track}
            extra={menuFor?.(track, index) ?? []}
            onPlay={() => {
              player.playTracks(songs, index, source);
              onPlay?.(track);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

type RowProps = { track: TrackSummary; extra: readonly MenuItem[]; onPlay: () => void };

function Row({ track, extra, onPlay }: RowProps) {
  const status = useTrackStatus(track.id);
  const liked = useIsLiked(track.id);
  const toggleLike = useToggleLike();
  const downloaded = useDownloads(({ items }) => items[track.id]?.status === 'saved');
  return (
    <SongRow
      track={track}
      status={status}
      liked={liked}
      downloaded={downloaded}
      onPlay={() => {
        if (usePlayerStore.getState().status !== 'idle' && status !== 'idle') player.toggle();
        else onPlay();
      }}
      onToggleLike={() => {
        toggleLike(track);
      }}
      menu={<SongMenu track={track} extra={extra} />}
    />
  );
}

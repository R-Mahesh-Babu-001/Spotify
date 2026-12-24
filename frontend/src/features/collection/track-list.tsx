import { useState } from 'react';
import { useNavigate } from 'react-router';
import { TrackRow } from '@/components/music/track-row';
import type { TrackSummary } from '@/components/music/types';
import { showToast } from '@/components/ui/toast-store';
import { useLikes } from '@/features/library/likes-store';
import { player } from '@/features/player/player-engine';
import { useTrackStatus } from '@/features/player/player-store';

type TrackListProps = { tracks: readonly TrackSummary[]; sourceId: string; numbered?: boolean };

/** Playing a song from the list queues the whole list from there. */
export function TrackList({ tracks, sourceId, numbered = false }: TrackListProps) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <ul>
      {tracks.map((track, index) => (
        <li key={track.id}>
          <ConnectedTrackRow
            track={track}
            number={numbered ? index + 1 : undefined}
            selected={selected === track.id}
            onSelect={() => {
              setSelected(track.id);
            }}
            onPlay={() => {
              player.playTracks(tracks, index, sourceId);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

type ConnectedTrackRowProps = {
  track: TrackSummary;
  number: number | undefined;
  selected: boolean;
  onSelect: () => void;
  onPlay: () => void;
};

function ConnectedTrackRow({ track, number, selected, onSelect, onPlay }: ConnectedTrackRowProps) {
  const navigate = useNavigate();
  const status = useTrackStatus(track.id);
  const liked = useLikes((state) => state.ids.has(track.id));
  const toggleLike = useLikes((state) => state.toggle);
  const { album } = track;
  const artist = track.artists[0]?.name;

  return (
    <TrackRow
      track={track}
      status={status}
      liked={liked}
      selected={selected}
      onSelect={onSelect}
      {...(number === undefined ? {} : { number })}
      actions={{
        onTogglePlay: () => {
          if (status === 'idle') onPlay();
          else player.toggle();
        },
        onToggleLike: () => {
          toggleLike(track.id);
          if (liked) {
            showToast({
              message: `Removed ${track.title} from liked songs`,
              action: {
                label: 'Undo',
                onClick: () => {
                  toggleLike(track.id);
                },
              },
            });
          }
        },
        onPlayNext: () => {
          player.playNext(track);
          showToast({ message: `${track.title} plays next` });
        },
        onAddToQueue: () => {
          player.addToQueue(track);
          showToast({ message: `Added ${track.title} to the queue` });
        },
        ...(artist
          ? {
              onGoToArtist: () => {
                void navigate(`/explore?q=${encodeURIComponent(artist)}`);
              },
            }
          : {}),
        ...(album
          ? {
              onGoToAlbum: () => {
                void navigate(`/album/${album.id}`);
              },
            }
          : {}),
      }}
    />
  );
}

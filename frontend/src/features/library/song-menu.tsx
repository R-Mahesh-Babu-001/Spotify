import { useNavigate } from 'react-router';
import type { TrackSummary } from '@/components/music/types';
import { IconButton } from '@/components/ui/icon-button';
import { Disc3, Download, DownloadDone, Ellipsis, Flag, Heart, ListEnd, ListPlus, ListStart, UserRound } from '@/components/ui/icons';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { showToast } from '@/components/ui/toast-store';
import { downloads } from '@/features/downloads';
import { useDownloads } from '@/features/downloads/manager';
import { removeDownloads } from '@/features/downloads/remove';
import { player } from '@/features/player/player-engine';
import { tellTeam } from '@/features/shell/tell-team';
import { choosePlaylistFor } from './add-to-playlist';
import { useIsLiked, useToggleLike } from './likes';

type SongMenuProps = {
  track: TrackSummary;
  /** Extra items at the end, for example "Remove from playlist". */
  extra?: readonly MenuItem[];
  /** For the player: the queue already has this song. */
  current?: boolean;
  variant?: 'quiet' | 'neutral';
};

export function SongMenu({ track, extra = [], current = false, variant = 'quiet' }: SongMenuProps) {
  const navigate = useNavigate();
  const liked = useIsLiked(track.id);
  const toggleLike = useToggleLike();
  const download = useDownloads(({ items }) => items[track.id]?.status);
  const artist = track.artists[0];
  const { album } = track;

  const items: MenuItem[] = [
    ...(current
      ? []
      : [
          {
            label: 'Play next',
            icon: ListStart,
            onSelect: () => {
              player.playNext(track);
              showToast({ message: `${track.title} plays next` });
            },
            disabled: !track.available,
          },
          {
            label: 'Add to queue',
            icon: ListEnd,
            onSelect: () => {
              player.addToQueue(track);
              showToast({ message: `Added ${track.title} to the queue` });
            },
            disabled: !track.available,
          },
        ]),
    {
      label: 'Add to playlist',
      icon: ListPlus,
      onSelect: () => {
        choosePlaylistFor(track);
      },
      disabled: !track.available,
    },
    {
      label: liked ? 'Remove like' : 'Like',
      icon: Heart,
      onSelect: () => {
        toggleLike(track);
      },
    },
    ...(download || (track.downloadable && track.available)
      ? [
          {
            label: download ? (download === 'saved' ? 'Remove download' : 'Cancel download') : 'Download',
            icon: download === 'saved' ? DownloadDone : Download,
            onSelect: () => {
              if (download) void removeDownloads([track]);
              else downloads.download([track]);
            },
          },
        ]
      : []),
    ...(artist
      ? [
          {
            label: 'Go to artist',
            icon: UserRound,
            onSelect: () => void navigate(`/artist/${artist.id}`),
          },
        ]
      : []),
    ...(album
      ? [
          {
            label: 'Go to album',
            icon: Disc3,
            onSelect: () => void navigate(`/album/${album.id}`),
          },
        ]
      : []),
    ...extra,
    {
      label: 'Report a problem',
      icon: Flag,
      onSelect: () => {
        tellTeam({ kind: 'report', song: track });
      },
    },
  ];

  return (
    <Menu
      trigger={
        <IconButton
          icon={Ellipsis}
          label={current ? 'More options' : `More options for ${track.title}`}
          variant={current ? 'plain' : variant}
        />
      }
      items={items}
    />
  );
}

import type { TrackSummary } from '@/components/music/types';
import { IconButton } from '@/components/ui/icon-button';
import { Download, DownloadDone } from '@/components/ui/icons';
import { downloads } from '.';
import { useDownloads } from './manager';
import { removeDownloads } from './remove';

type DownloadButtonProps = { title: string; songs: readonly TrackSummary[] };

/** Saves every song of a list that may be downloaded. Not shown when none may. */
export function DownloadButton({ title, songs }: DownloadButtonProps) {
  const allowed = songs.filter((song) => song.downloadable);
  const saved = useDownloads(({ items }) => allowed.filter(({ id }) => items[id]?.status === 'saved').length);
  const busy = useDownloads(({ items }) => allowed.some(({ id }) => items[id] && items[id].status !== 'saved'));
  if (allowed.length === 0) return null;
  const complete = saved === allowed.length;
  return (
    <IconButton
      icon={complete ? DownloadDone : Download}
      label={
        complete
          ? `Remove downloads of ${title}`
          : busy
            ? `Downloading ${title}: ${String(saved)} of ${String(allowed.length)}`
            : `Download ${title}`
      }
      variant="raised"
      loading={busy}
      onClick={() => {
        if (complete) void removeDownloads(allowed);
        else downloads.download(allowed);
      }}
    />
  );
}

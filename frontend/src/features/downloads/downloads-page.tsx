import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { SelectField } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Download as DownloadIcon, Trash2, X } from '@/components/ui/icons';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast-store';
import { SongList } from '@/features/library/song-list';
import { useAppConfig } from '@/features/shell/app-config';
import { Page } from '@/features/shell/page';
import { useSession } from '@/lib/api/session';
import { count, formatBytes } from '@/lib/format';
import { downloads } from '.';
import { type Download, LIMITS, usedBytes, useDownloads } from './manager';

/** Songs on this device. Also the page that opens when there is no connection. */
export function DownloadsPage() {
  const ready = useDownloads((state) => state.ready);
  const items = useDownloads((state) => state.items);
  const online = useSession((state) => state.status === 'in');
  const all = Object.values(items);
  const saved = all.filter(({ status }) => status === 'saved').map(({ track }) => track);
  const loading = all.filter(({ status }) => status !== 'saved');

  return (
    <Page title="Downloads" {...(online && { back: '/library' })}>
      <Space songs={saved.length} />
      {loading.length > 0 && (
        <ul aria-label="Downloading" className="mb-6 flex flex-col gap-2">
          {loading.map((item) => (
            <Loading key={item.track.id} item={item} />
          ))}
        </ul>
      )}
      {!ready ? (
        <div role="status" aria-label="Loading downloads" className="flex flex-col gap-2">
          {[1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16" />
          ))}
        </div>
      ) : saved.length > 0 ? (
        <SongList label="Downloaded songs" songs={saved} source={{ kind: 'downloads', id: 'me', title: 'Downloads' }} />
      ) : (
        loading.length === 0 && (
          <EmptyState
            icon={DownloadIcon}
            title="No downloads yet"
            message="Choose Download in the menu of a song, or on a playlist or album. Then you can listen without internet."
          />
        )
      )}
    </Page>
  );
}

function Space({ songs }: { songs: number }) {
  const used = useDownloads(usedBytes);
  const limit = useDownloads((state) => state.limitBytes);
  const [asking, setAsking] = useState(false);
  const { name } = useAppConfig();
  return (
    <section aria-label="Storage" className="mb-6 flex flex-col gap-4 rounded-panel bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-title-sm">
          {formatBytes(used)} of {formatBytes(limit)} used
        </p>
        <p className="text-body-sm text-muted">{count(songs, 'song')} on this device</p>
      </div>
      <ProgressBar value={(used / limit) * 100} label="Space used by downloads" tone={used > limit * 0.9 ? 'error' : 'accent'} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-48">
          <SelectField
            label="Use at most"
            value={limit}
            onChange={(event) => {
              downloads.setLimit(Number(event.target.value));
            }}
          >
            {LIMITS.map((bytes) => (
              <option key={bytes} value={bytes}>
                {formatBytes(bytes)}
              </option>
            ))}
          </SelectField>
        </div>
        {songs > 0 && (
          <Button
            variant="secondary"
            icon={Trash2}
            onClick={() => {
              setAsking(true);
            }}
          >
            Remove all
          </Button>
        )}
      </div>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title="Remove all downloads?"
        description={`This frees ${formatBytes(used)}. The songs stay on ${name}, and you can download them again.`}
        actions={
          <>
            <Button
              variant="quiet"
              onClick={() => {
                setAsking(false);
              }}
            >
              Keep them
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(false);
                downloads
                  .remove(Object.keys(useDownloads.getState().items))
                  .then(() => showToast({ message: 'All downloads removed' }))
                  .catch(() => showToast({ tone: 'error', message: 'Couldn’t remove the downloads. Please try again.' }));
              }}
            >
              Remove all
            </Button>
          </>
        }
      />
    </section>
  );
}

function Loading({ item: { track, status, progress } }: { item: Download }) {
  return (
    <li className="flex items-center gap-3 rounded-panel bg-surface py-2 pr-1 pl-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-title-sm">{track.title}</p>
        <div className="flex items-center gap-3 text-body-sm text-muted">
          <ProgressBar value={progress} size="sm" label={`Downloading ${track.title}`} />
          <span className="shrink-0">{status === 'waiting' ? 'Waiting' : `${String(progress)}%`}</span>
        </div>
      </div>
      <IconButton
        icon={X}
        label={`Cancel download of ${track.title}`}
        onClick={() => {
          void downloads.remove([track.id]);
        }}
      />
    </li>
  );
}

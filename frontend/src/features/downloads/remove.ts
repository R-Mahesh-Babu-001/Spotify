import { showToast } from '@/components/ui/toast-store';
import { count } from '@/lib/format';
import { downloads } from '.';

/** Removes songs from this device, with Undo. */
export async function removeDownloads(tracks: readonly { id: string; title: string }[]): Promise<void> {
  const [first] = tracks;
  if (!first) return;
  try {
    const undo = await downloads.remove(tracks.map(({ id }) => id));
    showToast({
      message: `Removed ${tracks.length === 1 ? first.title : count(tracks.length, 'download')} from this device`,
      action: { label: 'Undo', onClick: undo },
    });
  } catch {
    showToast({ tone: 'error', message: 'Couldn’t remove the downloads. Please try again.' });
  }
}

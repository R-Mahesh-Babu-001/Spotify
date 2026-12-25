import { showToast } from '@/components/ui/toast-store';
import { player } from '@/features/player/player-engine';
import { type CollectionKind, fetchCollection } from './use-collection';

/** For menus outside the collection's own page: gets its songs, then plays or queues them. */
export async function playCollection(
  kind: CollectionKind,
  id: string,
  title: string,
  how: 'play' | 'queue' = 'play',
): Promise<void> {
  try {
    const { songs } = await fetchCollection(kind, id);
    if (songs.length === 0) showToast({ message: `${title} has no songs yet.` });
    else if (how === 'play') player.playTracks(songs, 0, { kind, id, title });
    else {
      for (const song of songs) player.addToQueue(song);
      showToast({ message: `Added ${title} to the queue` });
    }
  } catch {
    showToast({ tone: 'error', message: `Couldn’t open ${title}. Check your connection.` });
  }
}

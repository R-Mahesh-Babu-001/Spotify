import { useCallback } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { player } from '@/features/player/player-engine';
import { useIsSourcePlaying, usePlayerStore } from '@/features/player/player-store';
import { type Collection, useCatalog } from '@/lib/catalog';

/** Play or pause for a whole album or playlist. */
export function useCollectionPlayer(collection: Collection): { playing: boolean; toggle: () => void } {
  const catalog = useCatalog();
  const playing = useIsSourcePlaying(collection.id);
  const { id, kind, title } = collection;

  const toggle = useCallback(() => {
    if (usePlayerStore.getState().sourceId === id) {
      player.toggle();
      return;
    }
    catalog.collection(kind, id).then(
      (result) => {
        if (result) player.playTracks(result.tracks, 0, id);
      },
      () => {
        showToast({ tone: 'error', message: `Couldn’t open ${title}. Try again.` });
      },
    );
  }, [catalog, id, kind, title]);

  return { playing, toggle };
}

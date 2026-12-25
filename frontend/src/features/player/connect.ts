import { clearToasts } from '@/components/ui/toast-store';
import { tracker } from '@/features/tracking';
import { api, ApiError, unwrap } from '@/lib/api/client';
import { toTrack } from '@/lib/api/mappers';
import { closeRecentSearches, loadRecentSearches } from '@/features/search/recent-searches';
import { downloads } from '@/features/downloads';
import { useDownloads } from '@/features/downloads/manager';
import { lastUserId, useSession } from '@/lib/api/session';
import { player, SongUnavailableError } from './player-engine';
import { usePlayerStore } from './player-store';
import { rememberPlayer } from './session';

/** Connects the player to the API and to tracking. Called once at startup. */
export function connectPlayer(): void {
  player.connect({
    loadStream: async (trackId) => {
      const saved = await downloads.audio(trackId);
      if (saved) return { url: saved, expiresAt: Infinity };
      try {
        const stream = await unwrap(
          api.POST('/api/v1/songs/{song_id}/stream', { params: { path: { song_id: trackId } } }),
        );
        return { url: stream.url, expiresAt: Date.parse(stream.expires_at) };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) throw new SongUnavailableError();
        throw error;
      }
    },
    lookup: async (ids) => {
      try {
        return (await unwrap(api.POST('/api/v1/songs/lookup', { body: { ids: ids.slice(0, 500) } }))).map(toTrack);
      } catch (error) {
        // Covers of downloads have new addresses after each start. The rest stays as it was.
        const { items } = useDownloads.getState();
        const known = usePlayerStore.getState().queue.map(({ track }) => items[track.id]?.track ?? track);
        if (known.length === 0) throw error;
        return known;
      }
    },
    listener: tracker,
  });
  let forget: (() => void) | null = null;
  let userId: string | null = null;
  useSession.subscribe(({ status, user }) => {
    if (status === 'checking') return;
    // Without a connection, whoever was logged in last can still play their downloads.
    const id = status === 'unreachable' ? lastUserId() : (user?.id ?? null);
    if (id === userId) {
      if (status === 'in') void downloads.check();
      return;
    }
    const someoneLeft = userId !== null;
    userId = id;
    forget?.();
    forget = null;
    if (someoneLeft) {
      // The login ended without logging out. The queue is still there if the same person comes back.
      void tracker.stop({ forget: false });
      player.clear();
      closeRecentSearches();
      clearToasts();
    }
    if (id) {
      tracker.start(id);
      loadRecentSearches(id);
      void downloads.open(id).then(() => {
        if (userId !== id) return;
        // After the downloads, so that the queue finds their covers.
        forget = rememberPlayer(id);
        if (status === 'in') void downloads.check();
      });
    } else {
      downloads.close();
    }
  });
  usePlayerStore.subscribe(({ status }) => {
    tracker.setPlaying(status === 'playing');
  });
}

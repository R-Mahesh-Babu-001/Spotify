import { tracker } from '@/features/tracking';
import { api, ApiError, unwrap } from '@/lib/api/client';
import { toTrack } from '@/lib/api/mappers';
import { loadRecentSearches } from '@/features/search/recent-searches';
import { useSession } from '@/lib/api/session';
import { player, SongUnavailableError } from './player-engine';
import { usePlayerStore } from './player-store';
import { rememberPlayer } from './session';

/** Connects the player to the API and to tracking. Called once at startup. */
export function connectPlayer(): void {
  player.connect({
    loadStream: async (trackId) => {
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
    lookup: async (ids) => (await unwrap(api.POST('/api/v1/songs/lookup', { body: { ids: ids.slice(0, 500) } }))).map(toTrack),
    listener: tracker,
  });
  let forget: (() => void) | null = null;
  let userId: string | null = null;
  useSession.subscribe(({ user }) => {
    if ((user?.id ?? null) === userId) return;
    userId = user?.id ?? null;
    forget?.();
    forget = null;
    if (user) {
      tracker.start(user.id);
      loadRecentSearches(user.id);
      forget = rememberPlayer(user.id);
    } else {
      // The login ended without logging out. The queue is still there for the next login.
      void tracker.stop({ forget: false });
      player.clear();
    }
  });
  usePlayerStore.subscribe(({ status }) => {
    tracker.setPlaying(status === 'playing');
  });
}

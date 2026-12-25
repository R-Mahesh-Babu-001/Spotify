import { api, unwrap } from '@/lib/api/client';
import { player } from './player-engine';

/** Tells the player how to get a playable address. Called once at startup. */
export function connectPlayer(): void {
  player.connect(async (trackId) => {
    const stream = await unwrap(
      api.POST('/api/v1/songs/{song_id}/stream', { params: { path: { song_id: trackId } } }),
    );
    return { url: stream.url, expiresAt: Date.parse(stream.expires_at), lyrics: [] };
  });
}

import { api, ApiError, unwrap } from '@/lib/api/client';
import { toTrack } from '@/lib/api/mappers';
import { DownloadManager, NotAllowedError } from './manager';

export const downloads = new DownloadManager({
  link: async (songId) => {
    try {
      const link = await unwrap(api.POST('/api/v1/songs/{song_id}/download', { params: { path: { song_id: songId } } }));
      return { url: link.url, bytes: link.size_bytes };
    } catch (error) {
      if (error instanceof ApiError && [403, 404].includes(error.status)) throw new NotAllowedError();
      throw error;
    }
  },
  lookup: async (ids) => (await unwrap(api.POST('/api/v1/songs/lookup', { body: { ids } }))).map(toTrack),
});

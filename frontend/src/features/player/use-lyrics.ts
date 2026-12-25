import { useQuery } from '@tanstack/react-query';
import type { LyricLine } from '@/components/music/lyrics-view';
import { api, unwrap } from '@/lib/api/client';

export function useLyrics(trackId: string) {
  return useQuery({
    queryKey: ['lyrics', trackId],
    staleTime: Infinity,
    queryFn: async (): Promise<LyricLine[]> => {
      const lines = await unwrap(
        api.GET('/api/v1/songs/{song_id}/lyrics', { params: { path: { song_id: trackId } } }),
      );
      return lines.map((line) => ({ timeMs: line.time_ms, text: line.text }));
    },
  });
}

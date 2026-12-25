import { LyricsView } from '@/components/music/lyrics-view';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { player } from './player-engine';
import { usePlayerStore } from './player-store';
import { useLyrics } from './use-lyrics';

export function LyricsPanel({ trackId, className }: { trackId: string; className: string }) {
  const lyrics = useLyrics(trackId);
  const positionMs = usePlayerStore((state) => state.positionMs);
  if (lyrics.isPending) {
    return (
      <div role="status" aria-label="Loading lyrics" className="space-y-3">
        {[1, 2, 3, 4].map((line) => (
          <Skeleton key={line} className="h-8" />
        ))}
      </div>
    );
  }
  if (lyrics.isError) {
    return (
      <ErrorState
        title="Couldn’t load the lyrics"
        message="The song keeps playing. Check your connection and try again."
        retrying={lyrics.isFetching}
        onRetry={() => void lyrics.refetch()}
      />
    );
  }
  if (lyrics.data.length === 0) return <p className="text-body-md text-muted">There are no lyrics for this song yet.</p>;
  return <LyricsView key={trackId} lines={lyrics.data} positionMs={positionMs} onSeek={player.seek} className={className} />;
}

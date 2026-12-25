import { Artwork } from '@/components/music/artwork';
import { LyricsView } from '@/components/music/lyrics-view';
import { artistNames, type TrackSummary } from '@/components/music/types';
import { Tabs } from '@/components/ui/tabs';
import { player } from './player-engine';
import { SeekBar, TransportControls, VolumeControl } from './player-parts';
import { usePlayerStore } from './player-store';
import { QueuePanel } from './queue-panel';

export function NowPlaying({ track }: { track: TrackSummary }) {
  return (
    <div className="flex flex-col gap-4">
      <Artwork
        artwork={track.artwork}
        alt={`Cover of ${track.album?.name ?? track.title}`}
        sizes="(min-width: 48rem) 388px, 92vw"
        priority
        className="mx-auto w-full max-w-[min(100%,46dvh)]"
      />
      <div className="min-w-0">
        <h2 className="line-clamp-2 text-headline-md break-words">{track.title}</h2>
        <p className="truncate text-body-lg text-muted">{artistNames(track.artists)}</p>
      </div>
      <SeekBar />
      <TransportControls />
      <VolumeControl />
      <Tabs
        label="Player panels"
        tabs={[
          { value: 'queue', label: 'Queue', content: <QueuePanel /> },
          { value: 'lyrics', label: 'Lyrics', content: <LyricsPanel /> },
        ]}
      />
    </div>
  );
}

function LyricsPanel() {
  const lines = usePlayerStore((state) => state.details?.lyrics);
  const positionMs = usePlayerStore((state) => state.positionMs);
  if (!lines || lines.length === 0) {
    return <p className="p-3 text-body-md text-muted">There are no lyrics for this song.</p>;
  }
  return <LyricsView lines={lines} positionMs={positionMs} onSeek={player.seek} className="h-72" />;
}

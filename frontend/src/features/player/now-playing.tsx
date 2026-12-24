import { Heart } from 'lucide-react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { LyricsView } from '@/components/music/lyrics-view';
import { artistNames, type TrackSummary } from '@/components/music/types';
import { IconButton } from '@/components/ui/icon-button';
import { Tabs } from '@/components/ui/tabs';
import { useLikes } from '@/features/library/likes-store';
import { formatTime } from '@/lib/format';
import { player } from './player-engine';
import { PlayerWaveform, TransportControls, VolumeControl } from './player-parts';
import { usePlayerStore } from './player-store';
import { QueuePanel } from './queue-panel';

type NowPlayingProps = { track: TrackSummary; onNavigate?: (() => void) | undefined };

/** Artwork, waveform, controls and panels. Used by the Desk and by the full player. */
export function NowPlaying({ track, onNavigate }: NowPlayingProps) {
  const liked = useLikes((state) => state.ids.has(track.id));
  const toggleLike = useLikes((state) => state.toggle);
  return (
    <div className="flex flex-col gap-4">
      <Artwork
        artwork={track.artwork}
        alt={`Cover of ${track.album?.name ?? track.title}`}
        sizes="(min-width: 75rem) 328px, 90vw"
        priority
        className="mx-auto w-full max-w-[min(100%,46dvh)] desk:max-w-none"
      />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-lg font-bold break-words">{track.title}</h2>
          <p className="truncate text-muted">{artistNames(track.artists)}</p>
        </div>
        <IconButton
          icon={Heart}
          label={liked ? 'Remove like' : 'Like'}
          pressed={liked}
          filled={liked}
          onClick={() => {
            toggleLike(track.id);
          }}
        />
      </div>
      <PlayerWaveform />
      <TransportControls />
      <VolumeControl />
      <Tabs
        label="Player panels"
        tabs={[
          { value: 'queue', label: 'Queue', content: <QueuePanel /> },
          { value: 'lyrics', label: 'Lyrics', content: <LyricsPanel /> },
          { value: 'details', label: 'Details', content: <Details track={track} onNavigate={onNavigate} /> },
        ]}
      />
    </div>
  );
}

function LyricsPanel() {
  const lines = usePlayerStore((state) => state.details?.lyrics);
  const positionMs = usePlayerStore((state) => state.positionMs);
  if (!lines || lines.length === 0) {
    return <p className="p-3 text-sm text-muted">There are no lyrics for this song.</p>;
  }
  return <LyricsView lines={lines} positionMs={positionMs} onSeek={player.seek} className="h-72" />;
}

function Details({ track, onNavigate }: NowPlayingProps) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-1 text-sm">
      <dt className="text-muted">Artist</dt>
      <dd>{artistNames(track.artists)}</dd>
      {track.album && (
        <>
          <dt className="text-muted">Album</dt>
          <dd>
            <Link to={`/album/${track.album.id}`} onClick={onNavigate} className="underline underline-offset-4">
              {track.album.name}
            </Link>
          </dd>
        </>
      )}
      <dt className="text-muted">Length</dt>
      <dd className="tabular-nums">{formatTime(track.durationMs)}</dd>
    </dl>
  );
}

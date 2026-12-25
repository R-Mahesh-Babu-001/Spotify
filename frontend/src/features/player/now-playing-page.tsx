import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { artistNames, type TrackSummary } from '@/components/music/types';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ChevronDown, Disc3, Heart, Lyrics, Queue } from '@/components/ui/icons';
import { Tabs } from '@/components/ui/tabs';
import { useIsLiked, useToggleLike } from '@/features/library/likes';
import { SongMenu } from '@/features/library/song-menu';
import { useGoBack } from '@/hooks/use-go-back';
import { useMediaQuery } from '@/hooks/use-media-query';
import { LyricsPanel } from './lyrics-panel';
import { PlayerNotice } from './player-notice';
import { SeekBar, TransportControls } from './player-parts';
import { type PlaySource, selectTrack, usePlayerStore } from './player-store';
import { QueuePanel } from './queue-panel';

const CLOSE_AFTER_PX = 90;

const sourceLabels: Record<PlaySource['kind'], string> = {
  playlist: 'Playing from playlist',
  album: 'Playing from album',
  artist: 'Playing from artist',
  genre: 'Playing from genre',
  liked: 'Playing from library',
  recent: 'Playing from history',
  section: 'Playing from Home',
  search: 'Playing from search',
  song: 'Playing song',
  downloads: 'Playing from this device',
};

/** Covers the whole screen on phones and tablets. On wide screens the player bar has the controls. */
export function NowPlayingPage() {
  const track = usePlayerStore(selectTrack);
  const isDesk = useMediaQuery('(min-width: 64rem)');
  if (!track) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-[calc(1rem+env(safe-area-inset-top))] desk:pt-10">
        <h1 className="sr-only">Now playing</h1>
        <EmptyState
          icon={Disc3}
          title="Nothing is playing"
          message="Choose a song and it appears here."
          action={
            <Link to="/" className="inline-flex min-h-touch items-center text-label-lg text-accent">
              Go to Home
            </Link>
          }
        />
      </div>
    );
  }
  return isDesk ? <Wide track={track} /> : <FullScreen track={track} />;
}

function Header({ track }: { track: TrackSummary }) {
  const source = usePlayerStore((state) => state.source);
  const goBack = useGoBack();
  return (
    <header className="flex w-full items-center justify-between">
      <IconButton icon={ChevronDown} label="Close player" variant="plain" onClick={goBack} />
      <div className="min-w-0 text-center">
        <p className="text-label-sm tracking-wider text-muted uppercase">
          {source ? sourceLabels[source.kind] : 'Now playing'}
        </p>
        {source && <p className="truncate text-title-sm">{source.title}</p>}
      </div>
      <SongMenu track={track} current />
    </header>
  );
}

function Title({ track }: { track: TrackSummary }) {
  const liked = useIsLiked(track.id);
  const toggleLike = useToggleLike();
  return (
    <section className="flex w-full items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-headline-lg">{track.title}</h1>
        <p className="mt-0.5 truncate text-body-lg text-muted">
          <PlayerNotice>{artistNames(track.artists)}</PlayerNotice>
        </p>
      </div>
      <IconButton
        icon={Heart}
        label={liked ? 'Remove like' : 'Like'}
        pressed={liked}
        filled={liked}
        onClick={() => {
          toggleLike(track);
        }}
      />
    </section>
  );
}

function FullScreen({ track }: { track: TrackSummary }) {
  const goBack = useGoBack();
  const [sheet, setSheet] = useState<'lyrics' | 'queue' | null>(null);
  const startY = useRef<number | null>(null);
  const setOpen = (open: boolean) => {
    if (!open) setSheet(null);
  };
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-between px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <Header track={track} />
      <div
        className="my-4 touch-none"
        onPointerDown={(event) => {
          startY.current = event.clientY;
        }}
        onPointerUp={(event) => {
          if (startY.current !== null && event.clientY - startY.current > CLOSE_AFTER_PX) goBack();
          startY.current = null;
        }}
        onPointerCancel={() => {
          startY.current = null;
        }}
      >
        {/* On low screens the image shrinks, so that the controls stay in view. */}
        <div className="mx-auto w-full max-w-[max(10rem,calc(100dvh-29rem))] overflow-hidden rounded-art border border-raised bg-bar">
          <Artwork artwork={track.artwork} alt={`Cover of ${track.title}`} sizes="(min-width: 32rem) 480px, 92vw" priority />
        </div>
      </div>
      <Title track={track} />
      <div className="mt-6">
        <SeekBar />
      </div>
      <div className="mt-4">
        <TransportControls />
      </div>
      <div className="mt-6 flex items-center justify-between">
        <Button variant="secondary" pill icon={Lyrics} onClick={() => { setSheet('lyrics'); }}>
          Lyrics
        </Button>
        <Button variant="secondary" pill icon={Queue} onClick={() => { setSheet('queue'); }}>
          Queue
        </Button>
      </div>
      <BottomSheet open={sheet === 'queue'} onOpenChange={setOpen} title="Queue">
        <QueuePanel />
      </BottomSheet>
      <BottomSheet open={sheet === 'lyrics'} onOpenChange={setOpen} title="Lyrics">
        <LyricsPanel trackId={track.id} className="h-[60dvh]" />
      </BottomSheet>
    </div>
  );
}

function Wide({ track }: { track: TrackSummary }) {
  return (
    <div className="mx-auto grid h-[calc(100dvh-6.5rem)] max-w-7xl grid-cols-2 gap-10 px-8 pt-6 pb-6">
      <div className="flex min-h-0 flex-col justify-center gap-6">
        <Header track={track} />
        <div className="mx-auto w-full max-w-[calc(100dvh-24rem)] overflow-hidden rounded-art border border-raised bg-bar">
          <Artwork artwork={track.artwork} alt={`Cover of ${track.title}`} sizes="560px" priority />
        </div>
        <Title track={track} />
      </div>
      <Tabs
        label="Player"
        className="flex min-h-0 flex-col"
        tabs={[
          { value: 'queue', label: 'Queue', content: <div className="h-[calc(100dvh-14rem)] overflow-y-auto"><QueuePanel /></div> },
          { value: 'lyrics', label: 'Lyrics', content: <LyricsPanel trackId={track.id} className="h-[calc(100dvh-14rem)]" /> },
        ]}
      />
    </div>
  );
}

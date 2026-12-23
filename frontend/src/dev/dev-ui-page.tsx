import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Copy,
  Ellipsis,
  Heart,
  Moon,
  Pencil,
  Play,
  Repeat,
  Search,
  Shuffle,
  SkipForward,
  Sun,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { DownloadButton } from '@/components/music/download-button';
import { LyricsView } from '@/components/music/lyrics-view';
import { QueueItem } from '@/components/music/queue-item';
import { AlbumTile, ArtistTile, PlaylistTile } from '@/components/music/tiles';
import { type TrackActions, TrackRow } from '@/components/music/track-row';
import type { DownloadStatus, TrackSummary } from '@/components/music/types';
import { Waveform } from '@/components/music/waveform';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Menu } from '@/components/ui/menu';
import { SearchField } from '@/components/ui/search-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Tabs } from '@/components/ui/tabs';
import { ToastRegion } from '@/components/ui/toast';
import { showToast } from '@/components/ui/toast-store';
import { useTheme } from '@/hooks/use-theme';
import { covers, lyrics, peaks, tracks } from './demo-data';
import './dev-ui.css';

const sections = [
  ['colors', 'Colors', ColorsDemo],
  ['type', 'Type and shape', TypeDemo],
  ['waveform', 'Waveform', WaveformDemo],
  ['track-row', 'TrackRow', TrackRowDemo],
  ['buttons', 'Button, IconButton', ButtonsDemo],
  ['fields', 'Input, SearchField, Slider', FieldsDemo],
  ['tiles', 'Artwork and tiles', TilesDemo],
  ['queue', 'QueueItem', QueueDemo],
  ['lyrics', 'LyricsView', LyricsDemo],
  ['downloads', 'DownloadButton', DownloadsDemo],
  ['overlays', 'Menu, Dialog, BottomSheet, Toast, Tooltip', OverlaysDemo],
  ['tabs', 'Tabs', TabsDemo],
  ['states', 'EmptyState, ErrorState, Skeleton', StatesDemo],
] as const;

export function DevUiPage() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="mx-auto flex max-w-6xl gap-10 px-4 pb-24 tablet:px-8">
      <nav aria-label="Components" className="sticky top-0 hidden h-dvh w-52 shrink-0 overflow-y-auto py-8 desk:block">
        <ul>
          {sections.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-art px-2 py-1.5 text-sm text-muted over:bg-raised over:text-ink">
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col gap-16 py-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">The listening desk</h1>
            <p className="max-w-prose text-muted">
              Every component in every state. Development only, with fictional artists.
            </p>
          </div>
          <IconButton
            icon={theme === 'dark' ? Sun : Moon}
            label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            variant="raised"
            onClick={toggleTheme}
          />
        </header>
        {sections.map(([id, title, Demo]) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-8 flex-col gap-6">
            <h2 id={`${id}-title`} className="text-xl font-bold">
              {title}
            </h2>
            <Demo />
          </section>
        ))}
      </main>
      <ToastRegion />
    </div>
  );
}

type SpecimenProps = { label: string; force?: 'hover' | 'focus'; children: ReactNode; className?: string };

function Specimen({ label, force, children, className = '' }: SpecimenProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <p className="text-xs text-muted">{label}</p>
      <div data-force={force}>{children}</div>
    </div>
  );
}

const swatches = [
  ['bg-canvas', 'Canvas', 'Page background'],
  ['bg-surface', 'Surface', 'Panels'],
  ['bg-raised', 'Raised', 'Hover, menus, selected'],
  ['bg-ink', 'Ink', 'Text, focus, sliders'],
  ['bg-muted', 'Muted', 'Secondary text'],
  ['bg-control', 'Control', 'Field outlines'],
  ['bg-accent', 'Marigold', 'Main action, progress, current track'],
  ['bg-error', 'Coral', 'Errors'],
] as const;

function ColorsDemo() {
  return (
    <ul className="grid grid-cols-2 gap-4 tablet:grid-cols-4">
      {swatches.map(([className, name, use]) => (
        <li key={name}>
          <div className={`h-16 rounded-panel ring-1 ring-control/40 ${className}`} />
          <p className="pt-2 text-sm font-semibold">{name}</p>
          <p className="text-sm text-muted">{use}</p>
        </li>
      ))}
    </ul>
  );
}

function TypeDemo() {
  const indic = [
    ['Devanagari', tracks.hindi],
    ['Kannada', tracks.kannada],
    ['Tamil', tracks.tamil],
    ['Telugu', tracks.telugu],
  ] as const;
  return (
    <>
      <div className="flex flex-col gap-3">
        <p className="font-display text-2xl font-bold">Pick up where you left off</p>
        <p className="font-display text-xl font-bold">New this week</p>
        <p className="font-display text-lg font-semibold">Panel heading</p>
        <p>Body text is Figtree at 16px, for descriptions and messages.</p>
        <p className="text-sm text-muted">Small text for artists, albums and details.</p>
        <p className="text-sm tabular-nums">Tabular times: 1:11 · 4:44 · 10:08</p>
      </div>
      <dl className="grid gap-4 tablet:grid-cols-2">
        {indic.map(([script, track]) => (
          <div key={script} className="rounded-panel bg-surface p-4">
            <dt className="text-xs text-muted">{script}</dt>
            <dd className="font-display text-xl font-bold">{track.title}</dd>
            <dd className="text-muted">{track.artists[0]?.name}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-4">
        <div className="grid size-24 place-items-center rounded-art bg-raised text-sm">Art 6px</div>
        <div className="grid size-24 place-items-center rounded-panel bg-raised text-sm">Panel 10px</div>
      </div>
    </>
  );
}

function WaveformDemo() {
  const durationMs = tracks.lanterns.durationMs;
  const [positionMs, setPositionMs] = useState(84_000);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setPositionMs((current) => (current + 250) % durationMs);
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [playing, durationMs]);

  return (
    <>
      <div className="flex flex-col gap-4 rounded-panel bg-surface p-4">
        <Waveform peaks={peaks} durationMs={durationMs} positionMs={positionMs} onSeek={setPositionMs} />
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setPlaying(!playing);
          }}
        >
          {playing ? 'Stop the demo' : 'Simulate playback'}
        </Button>
      </div>
      <p className="max-w-prose text-sm text-muted">
        Hover for a time preview, drag, or focus it and use the arrow keys (5 seconds), Page Up and Page
        Down (30 seconds), Home and End.
      </p>
      <div className="grid gap-6 tablet:grid-cols-3">
        <Specimen label="At the player’s width">
          <Waveform peaks={peaks} durationMs={durationMs} positionMs={positionMs} onSeek={setPositionMs} />
        </Specimen>
        <Specimen label="No peaks: plain progress bar">
          <Waveform peaks={null} durationMs={durationMs} positionMs={positionMs} onSeek={setPositionMs} />
        </Specimen>
        <Specimen label="Disabled: nothing loaded">
          <Waveform peaks={peaks} durationMs={0} positionMs={0} onSeek={setPositionMs} />
        </Specimen>
      </div>
    </>
  );
}

function demoActions(name: string, overrides: Partial<TrackActions> = {}): TrackActions {
  const say = (message: string) => () => {
    showToast({ message: `${message}: ${name}` });
  };
  return {
    onTogglePlay: say('Play or pause'),
    onToggleLike: say('Like'),
    onPlayNext: say('Play next'),
    onAddToQueue: say('Add to queue'),
    onAddToPlaylist: say('Add to playlist'),
    onToggleDownload: say('Download'),
    onGoToArtist: say('Go to artist'),
    onGoToAlbum: say('Go to album'),
    onShare: say('Share'),
    ...overrides,
  };
}

function LiveTrackList() {
  const list = [tracks.halfway, tracks.static, tracks.long, tracks.missing, tracks.hindi];
  const [current, setCurrent] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [liked, setLiked] = useState<ReadonlySet<string>>(new Set([tracks.static.id]));

  function toggleLike(track: TrackSummary) {
    const next = new Set(liked);
    if (!next.delete(track.id)) next.add(track.id);
    setLiked(next);
  }

  return (
    <div className="rounded-panel bg-surface p-2">
      {list.map((track, index) => (
        <TrackRow
          key={track.id}
          track={track}
          number={index + 1}
          status={current !== track.id ? 'idle' : playing ? 'playing' : 'paused'}
          liked={liked.has(track.id)}
          selected={selected === track.id}
          onSelect={() => {
            setSelected(track.id);
          }}
          actions={demoActions(track.title, {
            onTogglePlay: () => {
              setPlaying(current === track.id ? !playing : true);
              setCurrent(track.id);
            },
            onToggleLike: () => {
              toggleLike(track);
            },
          })}
        />
      ))}
    </div>
  );
}

function TrackRowDemo() {
  const track = tracks.lanterns;
  const actions = demoActions(track.title);
  return (
    <>
      <Specimen label="Live list with track numbers: click to select, double-click or tap to play">
        <LiveTrackList />
      </Specimen>
      <div className="grid gap-x-8 gap-y-5">
        <Specimen label="Default"><TrackRow track={track} actions={actions} /></Specimen>
        <Specimen label="Hover" force="hover"><TrackRow track={track} actions={actions} /></Specimen>
        <Specimen label="Focus" force="focus"><TrackRow track={track} actions={actions} /></Specimen>
        <Specimen label="Selected"><TrackRow track={track} actions={actions} selected /></Specimen>
        <Specimen label="Playing"><TrackRow track={track} actions={actions} status="playing" /></Specimen>
        <Specimen label="Paused"><TrackRow track={track} actions={actions} status="paused" /></Specimen>
        <Specimen label="Loading"><TrackRow track={track} actions={actions} status="loading" /></Specimen>
        <Specimen label="Unavailable">
          <TrackRow track={{ ...track, available: false }} actions={actions} />
        </Specimen>
        <Specimen label="Liked"><TrackRow track={track} actions={actions} liked /></Specimen>
        <Specimen label="Downloaded"><TrackRow track={track} actions={actions} downloaded /></Specimen>
        <Specimen label="Explicit"><TrackRow track={tracks.static} actions={actions} /></Specimen>
        <Specimen label="Everything at once, long title">
          <TrackRow track={{ ...tracks.long, explicit: true }} actions={actions} status="playing" liked downloaded />
        </Specimen>
        <Specimen label="Missing artwork"><TrackRow track={tracks.missing} actions={actions} /></Specimen>
      </div>
    </>
  );
}

const variants = ['primary', 'secondary', 'quiet', 'danger'] as const;
const variantLabels = { primary: 'Play', secondary: 'Save album', quiet: 'Cancel', danger: 'Delete track' };

function ButtonsDemo() {
  const [shuffle, setShuffle] = useState(true);
  const [liked, setLiked] = useState(true);
  const press = () => {
    showToast({ message: 'Button pressed' });
  };
  return (
    <>
      {variants.map((variant) => {
        const label = variantLabels[variant];
        return (
          <div key={variant} className="flex flex-wrap gap-5">
            <Specimen label={`${variant}, default`}><Button variant={variant} onClick={press}>{label}</Button></Specimen>
            <Specimen label="Hover" force="hover"><Button variant={variant} onClick={press}>{label}</Button></Specimen>
            <Specimen label="Focus" force="focus"><Button variant={variant} onClick={press}>{label}</Button></Specimen>
            <Specimen label="Icon"><Button variant={variant} icon={Play} onClick={press}>{label}</Button></Specimen>
            <Specimen label="Loading"><Button variant={variant} loading>{label}</Button></Specimen>
            <Specimen label="Disabled"><Button variant={variant} disabled>{label}</Button></Specimen>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-5">
        <Specimen label="Icon"><IconButton icon={SkipForward} label="Next" shortcut="N" onClick={press} /></Specimen>
        <Specimen label="Hover" force="hover"><IconButton icon={SkipForward} label="Next" onClick={press} /></Specimen>
        <Specimen label="Focus" force="focus"><IconButton icon={SkipForward} label="Next" onClick={press} /></Specimen>
        <Specimen label="Raised"><IconButton icon={SkipForward} label="Next" variant="raised" onClick={press} /></Specimen>
        <Specimen label="Primary, large"><IconButton icon={Play} filled label="Play" variant="primary" size="lg" onClick={press} /></Specimen>
        <Specimen label="Toggle">
          <IconButton icon={Shuffle} label="Shuffle" pressed={shuffle} onClick={() => { setShuffle(!shuffle); }} />
        </Specimen>
        <Specimen label="Filled toggle">
          <IconButton icon={Heart} label={liked ? 'Remove like' : 'Like'} pressed={liked} filled={liked} onClick={() => { setLiked(!liked); }} />
        </Specimen>
        <Specimen label="Off"><IconButton icon={Repeat} label="Repeat" pressed={false} onClick={press} /></Specimen>
        <Specimen label="Loading"><IconButton icon={Play} label="Loading" loading /></Specimen>
        <Specimen label="Disabled"><IconButton icon={SkipForward} label="Next" disabled /></Specimen>
      </div>
    </>
  );
}

function FieldsDemo() {
  const [query, setQuery] = useState('');
  const [filled, setFilled] = useState('low water');
  const [volume, setVolume] = useState(65);
  return (
    <>
      <div className="grid gap-5 tablet:grid-cols-2">
        <Input label="Display name" placeholder="How others see you" hint="You can change this later." />
        <Specimen label="Hover" force="hover"><Input label="Display name" /></Specimen>
        <Specimen label="Focus" force="focus"><Input label="Display name" /></Specimen>
        <Input label="Email" type="email" defaultValue="mira@" error="Enter a full email address, like mira@example.com." />
        <Input label="Password" type="password" defaultValue="tidewater" hint="At least 10 characters." />
        <Input label="Disabled" defaultValue="Can’t be edited" disabled />
      </div>
      <div className="grid gap-5 tablet:grid-cols-3">
        <Specimen label="Empty">
          <SearchField label="Search music" placeholder="Songs, albums, artists" shortcut="/" value={query} onValueChange={setQuery} />
        </Specimen>
        <Specimen label="With text">
          <SearchField label="Search with text" value={filled} onValueChange={setFilled} />
        </Specimen>
        <Specimen label="Loading">
          <SearchField label="Search while loading" value={filled} onValueChange={setFilled} loading />
        </Specimen>
      </div>
      <div className="grid gap-5 tablet:grid-cols-2">
        <Specimen label="Slider">
          <Slider label="Volume" value={volume} onValueChange={setVolume} valueText={`${String(volume)} percent`} />
        </Specimen>
        <Specimen label="Disabled"><Slider label="Volume, disabled" value={40} onValueChange={setVolume} disabled /></Specimen>
      </div>
    </>
  );
}

function TilesDemo() {
  const toggle = () => {
    showToast({ message: 'Play or pause' });
  };
  const here = '/dev/ui';
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 tablet:grid-cols-4">
      <Specimen label="Artwork"><Artwork artwork={covers.harbor} alt="Harbor Lights cover" /></Specimen>
      <Specimen label="Missing"><Artwork artwork={null} alt="No cover" /></Specimen>
      <Specimen label="Failed to load"><Artwork artwork={{ src: 'data:image/png;base64,broken' }} alt="Cover unavailable" /></Specimen>
      <Specimen label="Loading"><Skeleton className="aspect-square" /></Specimen>
      <Specimen label="AlbumTile"><AlbumTile to={here} title="Harbor Lights" artist="Mira Oakhaven" year={2026} artwork={covers.harbor} onTogglePlay={toggle} /></Specimen>
      <Specimen label="Hover" force="hover"><AlbumTile to={here} title="Small Machines" artist="The Paper Satellites" year={2025} artwork={covers.orbit} onTogglePlay={toggle} /></Specimen>
      <Specimen label="Playing"><AlbumTile to={here} title="Night Signals" artist="Neon Parish" year={2024} artwork={covers.signal} playing onTogglePlay={toggle} /></Specimen>
      <Specimen label="Long title, no cover"><AlbumTile to={here} title="Collected Recordings from the Old Town Hall, Volume Seven" artist="The Greater Northern Valley Community Wind Ensemble" year={1998} artwork={null} onTogglePlay={toggle} /></Specimen>
      <Specimen label="ArtistTile"><ArtistTile to={here} name="Odell Finch" detail="12 songs" image={covers.terraces} /></Specimen>
      <Specimen label="No image"><ArtistTile to={here} name="நிலா" detail="3 songs" image={null} /></Specimen>
      <Specimen label="PlaylistTile"><PlaylistTile to={here} title="Slow Sunday" trackCount={24} covers={[covers.night, covers.clay, covers.harbor, covers.orbit]} onTogglePlay={toggle} /></Specimen>
      <Specimen label="Empty playlist"><PlaylistTile to={here} title="New playlist" trackCount={0} covers={[]} onTogglePlay={toggle} /></Specimen>
    </div>
  );
}

type QueueEntry = { entryId: string; track: TrackSummary };

function QueueDemo() {
  const [entries, setEntries] = useState<QueueEntry[]>(() =>
    [tracks.lanterns, tracks.halfway, tracks.long, tracks.kannada, tracks.halfway].map((track, index) => ({
      entryId: `entry-${String(index)}`,
      track,
    })),
  );
  const [current, setCurrent] = useState('entry-0');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function remove(entry: QueueEntry) {
    const previous = entries;
    setEntries(entries.filter((other) => other !== entry));
    showToast({
      message: `Removed ${entry.track.title}`,
      action: { label: 'Undo', onClick: () => { setEntries(previous); } },
    });
  }

  return (
    <div className="w-full max-w-90 rounded-panel bg-surface p-2">
      {entries.length === 0 && <p className="p-4 text-sm text-muted">Nothing is queued.</p>}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id) return;
          const from = entries.findIndex((entry) => entry.entryId === active.id);
          const to = entries.findIndex((entry) => entry.entryId === over.id);
          setEntries(arrayMove(entries, from, to));
        }}
      >
        <SortableContext items={entries.map((entry) => entry.entryId)} strategy={verticalListSortingStrategy}>
          <ul aria-label="Queue">
            {entries.map((entry) => (
              <QueueItem
                key={entry.entryId}
                entryId={entry.entryId}
                track={entry.track}
                status={entry.entryId === current ? 'playing' : 'idle'}
                onPlay={() => { setCurrent(entry.entryId); }}
                onRemove={() => { remove(entry); }}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function LyricsDemo() {
  const [positionMs, setPositionMs] = useState(17_000);
  return (
    <div className="grid gap-6 tablet:grid-cols-2">
      <Specimen label="Synced: choose a line to jump to it">
        <LyricsView lines={lyrics} positionMs={positionMs} onSeek={setPositionMs} className="h-72 rounded-panel bg-surface p-3" />
      </Specimen>
      <Specimen label="Not synced">
        <LyricsView
          lines={lyrics.map((line) => ({ ...line, timeMs: null }))}
          positionMs={0}
          onSeek={setPositionMs}
          className="h-72 rounded-panel bg-surface p-3"
        />
      </Specimen>
    </div>
  );
}

const downloadStates: [string, DownloadStatus][] = [
  ['Not downloaded', { state: 'none' }],
  ['Queued', { state: 'queued' }],
  ['Downloading', { state: 'downloading', percent: 62 }],
  ['Downloaded', { state: 'downloaded' }],
  ['Failed', { state: 'failed' }],
];

function DownloadsDemo() {
  return (
    <div className="flex flex-wrap gap-6">
      {downloadStates.map(([label, status]) => (
        <Specimen key={label} label={label}>
          <DownloadButton status={status} itemName="Harbor Lights" onClick={() => { showToast({ message: label }); }} />
        </Specimen>
      ))}
      <Specimen label="Disabled"><DownloadButton status={{ state: 'none' }} itemName="Harbor Lights" disabled /></Specimen>
    </div>
  );
}

function OverlaysDemo() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const say = (message: string) => () => {
    showToast({ message });
  };
  return (
    <div className="flex flex-wrap items-end gap-5">
      <Specimen label="Menu">
        <Menu
          align="start"
          trigger={<IconButton icon={Ellipsis} label="Playlist options" variant="raised" />}
          items={[
            { label: 'Edit details', icon: Pencil, onSelect: say('Edit details') },
            { label: 'Copy link', icon: Copy, onSelect: say('Link copied') },
            { label: 'Shuffle play', icon: Shuffle, onSelect: say('Shuffle play'), disabled: true },
            'separator',
            { label: 'Delete playlist', icon: Trash2, destructive: true, onSelect: () => { setDialogOpen(true); } },
          ]}
        />
      </Specimen>
      <Specimen label="Dialog">
        <Button variant="secondary" onClick={() => { setDialogOpen(true); }}>Open dialog</Button>
      </Specimen>
      <Specimen label="BottomSheet">
        <Button variant="secondary" onClick={() => { setSheetOpen(true); }}>Open sheet</Button>
      </Specimen>
      <Specimen label="Toast">
        <Button variant="secondary" onClick={say('Added to Slow Sunday')}>Show toast</Button>
      </Specimen>
      <Specimen label="Toast with Undo">
        <Button
          variant="secondary"
          onClick={() => {
            showToast({ message: 'Removed from Liked songs', action: { label: 'Undo', onClick: say('Restored') } });
          }}
        >
          Show undo
        </Button>
      </Specimen>
      <Specimen label="Error toast">
        <Button
          variant="secondary"
          onClick={() => {
            showToast({ tone: 'error', message: 'Couldn’t save your like. Check your connection and try again.' });
          }}
        >
          Show error
        </Button>
      </Specimen>
      <Specimen label="Tooltip: hover or focus">
        <IconButton icon={Search} label="Search" shortcut="/" variant="raised" onClick={say('Search')} />
      </Specimen>
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Delete “Slow Sunday”?"
        description="The playlist is deleted for good. The songs stay in your library."
        actions={
          <>
            <Button variant="quiet" onClick={() => { setDialogOpen(false); }}>Keep it</Button>
            <Button variant="danger" onClick={() => { setDialogOpen(false); }}>Delete playlist</Button>
          </>
        }
      />
      <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen} title="Sleep timer">
        {['15 minutes', '30 minutes', '1 hour', 'End of this song'].map((choice) => (
          <button
            key={choice}
            type="button"
            onClick={() => {
              setSheetOpen(false);
              showToast({ message: `Sleep timer: ${choice}` });
            }}
            className="block min-h-touch w-full rounded-art px-2 text-left over:bg-raised"
          >
            {choice}
          </button>
        ))}
      </BottomSheet>
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs
      label="Player panels"
      className="max-w-90 rounded-panel bg-surface p-3"
      tabs={[
        { value: 'queue', label: 'Queue', content: <p className="text-sm text-muted">What plays next.</p> },
        { value: 'lyrics', label: 'Lyrics', content: <p className="text-sm text-muted">Words, line by line.</p> },
        { value: 'details', label: 'Details', content: <p className="text-sm text-muted">Credits and release date.</p> },
        { value: 'disabled', label: 'Disabled', content: null, disabled: true },
      ]}
    />
  );
}

function StatesDemo() {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="grid items-start gap-5 tablet:grid-cols-2">
      <EmptyState
        icon={Heart}
        title="No liked songs yet"
        message="Tap the heart on any song and it will be kept here."
        action={<Button onClick={() => { showToast({ message: 'Explore' }); }}>Find something to like</Button>}
      />
      <EmptyState
        icon={WifiOff}
        title="You’re offline"
        message="Search needs a connection. Your downloads still play."
        action={<Button variant="secondary" onClick={() => { showToast({ message: 'Downloads' }); }}>Open downloads</Button>}
      />
      <ErrorState
        title="This album didn’t load"
        message="The server took too long to answer. Your music keeps playing."
        retrying={retrying}
        onRetry={() => {
          setRetrying(true);
          setTimeout(() => { setRetrying(false); }, 1500);
        }}
      />
      <div role="status" aria-label="Loading songs" className="flex flex-col gap-3 rounded-panel bg-surface p-3">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-3">
            <Skeleton className="size-12 dense:size-10" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

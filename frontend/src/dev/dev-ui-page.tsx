import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Copy,
  Ellipsis,
  Heart,
  Pencil,
  Play,
  Repeat,
  Search,
  Shuffle,
  SkipForward,
  Trash2,
  WifiOff,
} from '@/components/ui/icons';
import { type ReactNode, useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { CoverCard } from '@/components/music/cover-card';
import { GenreTile } from '@/components/music/genre-tile';
import { LibraryRow } from '@/components/music/library-row';
import { LyricsView } from '@/components/music/lyrics-view';
import { QueueItem } from '@/components/music/queue-item';
import { ShortcutTile } from '@/components/music/shortcut-tile';
import { SongRow } from '@/components/music/song-row';
import type { TrackSummary } from '@/components/music/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { CheckBox } from '@/components/ui/check-box';
import { Chips, Segmented } from '@/components/ui/choice';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { FileButton, FileDrop } from '@/components/ui/file-drop';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Menu } from '@/components/ui/menu';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SearchField } from '@/components/ui/search-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs } from '@/components/ui/tabs';
import { ToastRegion } from '@/components/ui/toast';
import { showToast } from '@/components/ui/toast-store';
import { covers, lyrics, tracks } from './demo-data';
import './dev-ui.css';

const sections = [
  ['colors', 'Colors', ColorsDemo],
  ['type', 'Type and shape', TypeDemo],
  ['home-cards', 'ShortcutTile, CoverCard', HomeCardsDemo],
  ['song-row', 'SongRow', SongRowDemo],
  ['buttons', 'Button, IconButton', ButtonsDemo],
  ['fields', 'Input, SearchField, Slider, Switch', FieldsDemo],
  ['admin', 'Admin: fields, filters, badges, files', AdminDemo],
  ['tiles', 'Artwork, GenreTile, LibraryRow', TilesDemo],
  ['queue', 'QueueItem', QueueDemo],
  ['lyrics', 'LyricsView', LyricsDemo],
  ['overlays', 'Menu, Dialog, BottomSheet, Toast, Tooltip', OverlaysDemo],
  ['tabs', 'Tabs', TabsDemo],
  ['states', 'EmptyState, ErrorState, Skeleton', StatesDemo],
] as const;

export function DevUiPage() {
  return (
    <div className="mx-auto flex max-w-6xl gap-10 px-4 pb-24 tablet:px-8">
      <nav aria-label="Components" className="sticky top-0 hidden h-dvh w-52 shrink-0 overflow-y-auto py-8 desk:block">
        <ul>
          {sections.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-art px-2 py-1.5 text-body-md text-muted over:bg-raised over:text-ink">
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col gap-16 py-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-headline-lg font-bold">Lowtide components</h1>
            <p className="max-w-prose text-muted">
              Every component in every state. Development only, with fictional artists.
            </p>
          </div>
        </header>
        {sections.map(([id, title, Demo]) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-8 flex-col gap-6">
            <h2 id={`${id}-title`} className="text-headline-md font-bold">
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
      <p className="text-body-sm text-muted">{label}</p>
      <div data-force={force}>{children}</div>
    </div>
  );
}

const swatches = [
  ['bg-canvas', 'Canvas', 'Page background'],
  ['bg-header', 'Header', 'Phone header, sidebar'],
  ['bg-surface', 'Surface', 'Cards and rows'],
  ['bg-bar', 'Bar', 'Navigation, player bar, menus'],
  ['bg-raised', 'Raised', 'Hover, mini player, tracks'],
  ['bg-ink', 'Ink', 'Text'],
  ['bg-muted', 'Muted', 'Secondary text'],
  ['bg-control', 'Control', 'Field outlines'],
  ['bg-accent', 'Orange', 'Main action, progress, active items'],
  ['bg-error', 'Error', 'Errors'],
] as const;

function ColorsDemo() {
  return (
    <ul className="grid grid-cols-2 gap-4 tablet:grid-cols-4">
      {swatches.map(([className, name, use]) => (
        <li key={name}>
          <div className={`h-16 rounded-panel ring-1 ring-control/40 ${className}`} />
          <p className="pt-2 text-body-md font-semibold">{name}</p>
          <p className="text-body-md text-muted">{use}</p>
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
        <p className="text-headline-lg font-bold">Pick up where you left off</p>
        <p className="text-headline-md font-bold">New this week</p>
        <p className="text-headline-sm font-semibold">Panel heading</p>
        <p>Body text is Plus Jakarta Sans at 16px, for descriptions and messages.</p>
        <p className="text-body-md text-muted">Small text for artists, albums and details.</p>
        <p className="text-body-md tabular-nums">Tabular times: 1:11 · 4:44 · 10:08</p>
      </div>
      <dl className="grid gap-4 tablet:grid-cols-2">
        {indic.map(([script, track]) => (
          <div key={script} className="rounded-panel bg-surface p-4">
            <dt className="text-body-sm text-muted">{script}</dt>
            <dd className="text-headline-md font-bold">{track.title}</dd>
            <dd className="text-muted">{track.artists[0]?.name}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-4">
        <div className="grid size-24 place-items-center rounded-art bg-raised text-body-md">Art 8px</div>
        <div className="grid size-24 place-items-center rounded-panel bg-raised text-body-md">Panel 12px</div>
      </div>
    </>
  );
}

function HomeCardsDemo() {
  const play = () => {
    showToast({ message: 'Play' });
  };
  const long = tracks.long;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 tablet:grid-cols-4">
        <Specimen label="ShortcutTile"><ShortcutTile title="Harbor Lights" artwork={covers.harbor} action={play} /></Specimen>
        <Specimen label="Hover" force="hover"><ShortcutTile title="Small Machines" artwork={covers.orbit} action={play} /></Specimen>
        <Specimen label="Long title"><ShortcutTile title={long.title} artwork={long.artwork} action={play} /></Specimen>
        <Specimen label="No cover"><ShortcutTile title="Loose Tapes" artwork={null} action={play} /></Specimen>
      </div>
      <div className="flex flex-wrap gap-3">
        <Specimen label="CoverCard"><CoverCard title="Harbor Lights" subtitle="Mira Oakhaven" artwork={covers.harbor} action={play} /></Specimen>
        <Specimen label="Hover" force="hover"><CoverCard title="Small Machines" subtitle="The Paper Satellites" artwork={covers.orbit} action={play} /></Specimen>
        <Specimen label="Focus" force="focus"><CoverCard title="Night Signals" subtitle="Neon Parish" artwork={covers.signal} action={play} /></Specimen>
        <Specimen label="Long title, no cover"><CoverCard title={long.title} subtitle="The Greater Northern Valley Ensemble" artwork={null} action={play} /></Specimen>
      </div>
    </>
  );
}

function SongRowDemo() {
  const track = tracks.lanterns;
  const [liked, setLiked] = useState(false);
  const row = {
    track,
    liked: false,
    onPlay: () => {
      showToast({ message: 'Play' });
    },
    onToggleLike: () => {
      showToast({ message: 'Like' });
    },
    menu: <IconButton icon={Ellipsis} label="More options" />,
  };
  return (
    <div className="grid gap-x-8 gap-y-5">
      <Specimen label="Default, press the heart">
        <SongRow {...row} liked={liked} onToggleLike={() => { setLiked(!liked); }} />
      </Specimen>
      <Specimen label="Hover" force="hover"><SongRow {...row} /></Specimen>
      <Specimen label="Focus" force="focus"><SongRow {...row} /></Specimen>
      <Specimen label="Playing"><SongRow {...row} status="playing" /></Specimen>
      <Specimen label="Paused"><SongRow {...row} status="paused" /></Specimen>
      <Specimen label="Loading"><SongRow {...row} status="loading" /></Specimen>
      <Specimen label="Liked"><SongRow {...row} liked /></Specimen>
      <Specimen label="Unavailable"><SongRow {...row} track={{ ...track, available: false }} /></Specimen>
      <Specimen label="Everything at once, long title">
        <SongRow {...row} track={{ ...tracks.long, explicit: true }} status="playing" liked />
      </Specimen>
      <Specimen label="Missing artwork"><SongRow {...row} track={tracks.missing} /></Specimen>
    </div>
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
  const [isPublic, setPublic] = useState(true);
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
        <Specimen label="Switch"><Switch label="Public" hint="Everybody with the link can listen." checked={isPublic} onChange={setPublic} /></Specimen>
        <Specimen label="Off"><Switch label="Private session" checked={false} onChange={setPublic} /></Specimen>
      </div>
    </>
  );
}

const periods = [
  { value: 'week', label: '7 days' },
  { value: 'month', label: '30 days' },
] as const;

function AdminDemo() {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [checked, setChecked] = useState(true);
  const files = (chosen: File[]) => {
    showToast({ message: `${String(chosen.length)} chosen` });
  };
  return (
    <div className="grid gap-6 tablet:grid-cols-2">
      <Specimen label="TextField"><TextField label="Song title" required placeholder="e.g. Midnight Pulse" /></Specimen>
      <Specimen label="Error"><TextField label="Artist" required error="Enter the artist." /></Specimen>
      <Specimen label="Hint and disabled"><TextField label="Album" hint="Leave empty for a single" disabled /></Specimen>
      <Specimen label="SelectField"><SelectField label="Genre"><option>Ambient</option><option>Indie</option></SelectField></Specimen>
      <Specimen label="TextArea"><TextArea label="Lyrics" rows={3} /></Specimen>
      <Specimen label="Chips"><Chips label="Period" options={periods} value={period} onChange={setPeriod} /></Specimen>
      <Specimen label="Chips, light"><Chips label="Period, light" tone="light" options={periods} value={period} onChange={setPeriod} /></Specimen>
      <Specimen label="Segmented"><Segmented label="Period, segmented" options={periods} value={period} onChange={setPeriod} /></Specimen>
      <Specimen label="CheckBox"><CheckBox label="Select all" showLabel checked={checked} onChange={setChecked} /></Specimen>
      <Specimen label="Mixed"><CheckBox label="Some" showLabel mixed checked={false} onChange={setChecked} /></Specimen>
      <Specimen label="Badge">
        <div className="flex flex-wrap gap-2">
          <Badge tone="accent" dot>Published</Badge>
          <Badge tone="info" dot>Scheduled</Badge>
          <Badge tone="neutral" dot>Draft</Badge>
          <Badge tone="danger" dot>Hidden</Badge>
          <Badge tone="fresh">New</Badge>
          <Badge tone="solid">Owner</Badge>
          <Badge tone="plain">Editor</Badge>
          <Badge tone="quiet">Viewer</Badge>
        </div>
      </Specimen>
      <Specimen label="Avatar">
        <div className="flex items-center gap-3">
          <Avatar name="Maya Lin" size="sm" />
          <Avatar name="Maya Lin" />
          <Avatar name="Maya Lin" size="lg" />
          <Avatar name="Maya Lin" size="xl" />
        </div>
      </Specimen>
      <Specimen label="ProgressBar"><ProgressBar value={64} label="Storage used" /></Specimen>
      <Specimen label="Nearly full"><ProgressBar value={92} label="Storage used, nearly full" tone="error" /></Specimen>
      <Specimen label="FileDrop"><FileDrop label="Choose audio" accept="audio/*" onFiles={files} className="p-6">Tap to add audio</FileDrop></Specimen>
      <Specimen label="FileButton">
        <FileButton label="Choose a picture" accept="image/*" onFiles={files} className="min-h-touch rounded-full border border-raised bg-bar px-4 text-label-lg">
          Choose a picture
        </FileButton>
      </Specimen>
    </div>
  );
}

function TilesDemo() {
  const here = '/dev/ui';
  const more = <IconButton icon={Ellipsis} label="More options" />;
  return (
    <>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 tablet:grid-cols-4">
        <Specimen label="Artwork"><Artwork artwork={covers.harbor} alt="Harbor Lights cover" /></Specimen>
        <Specimen label="Missing"><Artwork artwork={null} alt="No cover" /></Specimen>
        <Specimen label="Failed to load"><Artwork artwork={{ src: 'data:image/png;base64,broken' }} alt="Cover unavailable" /></Specimen>
        <Specimen label="Loading"><Skeleton className="aspect-square" /></Specimen>
        <Specimen label="GenreTile"><GenreTile to={here} name="Ambient" artwork={covers.night} /></Specimen>
        <Specimen label="Hover" force="hover"><GenreTile to={here} name="Electronic" artwork={covers.signal} /></Specimen>
        <Specimen label="Long name"><GenreTile to={here} name="Experimental electroacoustic" artwork={covers.clay} /></Specimen>
        <Specimen label="No image"><GenreTile to={here} name="Jazz" artwork={null} /></Specimen>
      </div>
      <Specimen label="LibraryRow"><LibraryRow action={here} title="Late Night Drive" detail="Playlist • 24 songs" artwork={covers.harbor} menu={more} /></Specimen>
      <Specimen label="Hover" force="hover"><LibraryRow action={here} title="Night Signals" detail="Album • Neon Parish" artwork={covers.signal} menu={more} /></Specimen>
      <Specimen label="Long title, no image"><LibraryRow action={here} title={tracks.long.title} detail="Playlist • 1 song" artwork={null} menu={more} /></Specimen>
    </>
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
      {entries.length === 0 && <p className="p-4 text-body-md text-muted">Nothing is queued.</p>}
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
        { value: 'queue', label: 'Queue', content: <p className="text-body-md text-muted">What plays next.</p> },
        { value: 'lyrics', label: 'Lyrics', content: <p className="text-body-md text-muted">Words, line by line.</p> },
        { value: 'details', label: 'Details', content: <p className="text-body-md text-muted">Credits and release date.</p> },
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

import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/choice';
import { ProgressBar } from '@/components/ui/progress-bar';
import { useGenres } from '@/features/search/use-search';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { formatMoment } from '@/lib/dates';
import { formatBytes } from '@/lib/format';
import { PageBody, panel, SubHeader } from '../admin-page';
import { check, type Details, emptyDetails, type Problems, toInput, withTags } from '../songs/details';
import { PublishOptions, SongFields, SongSwitches } from '../songs/song-fields';
import { LeaveWarning } from '../leave-warning';
import type { Schemas } from '../use-admin';
import { ArtworkField } from './artwork-field';
import { AudioField, useStorage } from './audio-field';
import { BulkUpload } from './bulk-upload';
import { readTags, titleFromName } from './files';
import { Footer, footerButton, TransferStatus } from './footer';
import { Transfer } from './send';
import { isAtRisk, useTransfer } from './use-transfer';

const views = [
  { value: 'single', label: 'Single song' },
  { value: 'bulk', label: 'Bulk upload' },
] as const;

export function UploadPage() {
  const [view, setView] = useState<'single' | 'bulk'>('single');
  // A new key empties the form for the next song.
  const [round, setRound] = useState(0);
  const [singleAtRisk, setSingleAtRisk] = useState(false);
  const [bulkAtRisk, setBulkAtRisk] = useState(false);
  return (
    <>
      <SubHeader title="Upload Song" back="/admin/songs" keepBack>
        <Badge tone="neutral" strong>
          <span className="text-accent">Admin</span>
        </Badge>
      </SubHeader>
      <LeaveWarning
        when={singleAtRisk || bulkAtRisk}
        description="Songs that are still uploading are not saved. Songs that are being prepared go on without this page."
      />
      <PageBody gap="lg">
        <Segmented label="How many songs" options={views} value={view} onChange={setView} />
        <StorageNotice />
        {/* Both stay in place, so that switching loses nothing. */}
        <div hidden={view !== 'single'}>
          <SingleUpload
            key={round}
            active={view === 'single'}
            onAtRisk={setSingleAtRisk}
            onAnother={() => {
              setRound(round + 1);
            }}
          />
        </div>
        <div hidden={view !== 'bulk'}>
          <BulkUpload active={view === 'bulk'} onAtRisk={setBulkAtRisk} />
        </div>
      </PageBody>
    </>
  );
}

/** Shown from 80% on. */
function StorageNotice() {
  const { data } = useStorage();
  if (!data?.warning) return null;
  return (
    <div role="status" className={cx(panel, 'space-y-2 p-4')}>
      <p className={cx('text-title-sm', data.full && 'text-error')}>
        {data.full ? 'The storage is full. Delete songs before you upload more.' : 'The storage is almost full.'}
      </p>
      <ProgressBar value={(data.used_bytes / data.limit_bytes) * 100} tone={data.full ? 'error' : 'accent'} />
      <p className="text-label-sm text-muted">
        {formatBytes(data.used_bytes)} of {formatBytes(data.limit_bytes)} used
      </p>
    </div>
  );
}

type SingleUploadProps = { active: boolean; onAtRisk: (atRisk: boolean) => void; onAnother: () => void };

function SingleUpload({ active, onAtRisk, onAnother }: SingleUploadProps) {
  const genres = useGenres();
  const [audio, setAudio] = useState<File | null>(null);
  const [artwork, setArtwork] = useState<File | null>(null);
  const [details, setDetails] = useState<Details>(emptyDetails);
  const [problems, setProblems] = useState<Problems>({});
  const [done, setDone] = useState<Schemas['AdminSongOut'] | null>(null);
  const transfer = useTransfer(setDone);
  const locked = transfer.state.step !== 'idle';
  const atRisk = isAtRisk(transfer.state);
  useEffect(() => {
    onAtRisk(atRisk);
  }, [atRisk, onAtRisk]);

  const change = (next: Partial<Details>) => {
    setDetails((current) => ({ ...current, ...next }));
    setProblems((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !(field in next))));
  };

  function chooseAudio(file: File | null) {
    setAudio(file);
    setProblems((current) => Object.fromEntries(Object.entries(current).filter(([field]) => field !== 'audio')));
    if (!file) return;
    void readTags(file).then((tags) => {
      setDetails((current) => withTags(current, tags, titleFromName(file.name), genres.data ?? []));
      setArtwork((current) => current ?? tags.picture ?? null);
    });
  }

  function submit(mode: Details['mode']) {
    const wanted = { ...details, mode };
    const found = check(wanted);
    if (!audio) found.audio = 'Add the audio file first.';
    setDetails(wanted);
    setProblems(found);
    if (Object.keys(found).length > 0 || !audio) {
      // After React has marked the fields.
      setTimeout(() => {
        const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (found.audio) document.getElementById('main')?.scrollIntoView();
        else first?.focus();
      });
      return;
    }
    transfer.start(Transfer.song(toInput(wanted), audio, artwork));
  }

  if (done) return <Done song={done} onAnother={onAnother} />;
  const mainLabels = {
    now: 'Publish song',
    schedule: 'Schedule song',
    draft: 'Upload draft',
    hidden: 'Upload',
  };
  return (
    <>
      <fieldset disabled={locked} className="grid items-start gap-6 disabled:opacity-60 desk:grid-cols-2">
        <legend className="sr-only">New song</legend>
        <div className="space-y-6">
          <AudioField required file={audio} onFile={chooseAudio} error={problems.audio} disabled={locked} />
          <ArtworkField file={artwork} onFile={setArtwork} disabled={locked} />
        </div>
        <div className="space-y-6 desk:col-start-2 desk:row-span-2 desk:row-start-1">
          <SongFields value={details} onChange={change} problems={problems} />
        </div>
        <div className="space-y-6">
          <SongSwitches value={details} onChange={change} />
          <PublishOptions value={details} onChange={change} problem={problems.publishAt} />
        </div>
      </fieldset>
      {active && (
        <Footer>
          {transfer.state.step === 'idle' ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                className={cx(footerButton, 'border border-highest bg-raised over:bg-highest')}
                onClick={() => {
                  submit('draft');
                }}
              >
                Save draft
              </button>
              <button
                type="button"
                className={cx(footerButton, 'bg-accent font-bold text-on-accent over:opacity-90')}
                onClick={() => {
                  submit(details.mode);
                }}
              >
                {mainLabels[details.mode]}
              </button>
            </div>
          ) : (
            <TransferStatus
              state={transfer.state}
              name={details.title}
              onRetry={transfer.retry}
              onCancel={transfer.cancel}
            />
          )}
        </Footer>
      )}
    </>
  );
}

function Done({ song, onAnother }: { song: Schemas['AdminSongOut']; onAnother: () => void }) {
  const messages = {
    published: 'is published. Listeners can play it now.',
    scheduled: `will be published ${song.publish_at ? formatMoment(song.publish_at) : 'later'}.`,
    draft: 'is saved as a draft. Only the team can see it.',
    hidden: 'is saved, but hidden.',
  };
  return (
    <section role="status" className={cx(panel, 'flex flex-col items-center gap-4 p-6 text-center')}>
      <Artwork artwork={toArtwork(song.artwork)} sizes="160px" priority className="size-40" />
      <div>
        <h2 className="text-headline-sm">{song.title}</h2>
        <p className="text-body-md text-muted">
          {song.artist.name} • {messages[song.publish_status]}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onAnother}>Upload another</Button>
        <Link
          to="/admin/songs"
          className="inline-flex min-h-touch items-center rounded-full border border-raised bg-bar px-5 text-label-lg over:bg-raised"
        >
          Go to songs
        </Link>
      </div>
    </section>
  );
}

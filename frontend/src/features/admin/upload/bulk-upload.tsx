import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { FileButton, FileDrop } from '@/components/ui/file-drop';
import { IconButton } from '@/components/ui/icon-button';
import { Add, CircleAlert, CircleCheck, Download, RotateCw, Upload, X } from '@/components/ui/icons';
import { ProgressBar } from '@/components/ui/progress-bar';
import { showToast } from '@/components/ui/toast-store';
import { useGenres } from '@/features/search/use-search';
import { cx } from '@/lib/cx';
import { count, formatBytes } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { panel } from '../admin-page';
import { check, type Details, emptyDetails, type Problems, toInput, withTags } from '../songs/details';
import { PublishOptions } from '../songs/song-fields';
import { problemText } from '../use-admin';
import { useStorage } from './audio-field';
import { csvTemplate, fromCsvRow, parseCsv } from './csv';
import { AUDIO_ACCEPT, audioProblem, readTags, titleFromName } from './files';
import { Footer, footerButton } from './footer';
import { isCancelled, Transfer, UploadError } from './send';

export const MAX_FILES = 25;
const AT_ONCE = 2;

type Status =
  | { step: 'review' }
  | { step: 'waiting' }
  | { step: 'sending'; percent: number }
  | { step: 'processing' }
  | { step: 'done' }
  | { step: 'failed'; message: string };

type Item = {
  id: number;
  file: File;
  artwork: File | null;
  details: Details;
  problems: Problems;
  status: Status;
};

let nextId = 1;

/** Many files: read their tags, check the details, then send them two at a time. */
export function BulkUpload({ active }: { active: boolean }) {
  const client = useQueryClient();
  const genres = useGenres();
  const maxMb = useStorage().data?.upload_max_mb;
  const [items, setItems] = useState<Item[]>([]);
  const [publish, setPublish] = useState<Pick<Details, 'mode' | 'publishAt'>>({
    mode: 'draft',
    publishAt: '',
  });
  const [publishProblem, setPublishProblem] = useState<string>();
  const [refused, setRefused] = useState<string[]>([]);
  const running = useRef(new Map<number, { transfer: Transfer; stop: AbortController }>());
  // The songs that wait for their turn.
  const queue = useRef<Item[]>([]);

  const update = (id: number, change: Partial<Item> | ((item: Item) => Partial<Item>)) => {
    setItems((all) =>
      all.map((item) =>
        item.id === id
          ? {
              ...item,
              ...(typeof change === 'function' ? change(item) : change),
            }
          : item,
      ),
    );
  };

  useEffect(() => {
    const all = running.current;
    return () => {
      for (const { transfer, stop } of all.values()) {
        stop.abort();
        void transfer.discard();
      }
    };
  }, []);

  const busy = items.some(({ status }) => ['waiting', 'sending', 'processing'].includes(status.step));
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [busy]);

  function add(files: File[]) {
    const known = new Set(items.map(({ file }) => `${file.name}/${String(file.size)}`));
    const problems: string[] = [];
    const good: File[] = [];
    for (const file of files) {
      const problem = known.has(`${file.name}/${String(file.size)}`)
        ? 'This file is already in the list.'
        : (audioProblem(file, maxMb) ??
          (items.length + good.length >= MAX_FILES ? `Only ${String(MAX_FILES)} songs fit in one upload.` : null));
      if (problem) problems.push(`${file.name}: ${problem}`);
      else good.push(file);
    }
    setRefused(problems);
    const added = good.map((file): Item => ({
      id: nextId++,
      file,
      artwork: null,
      details: emptyDetails,
      problems: {},
      status: { step: 'review' },
    }));
    setItems((all) => [...all, ...added]);
    // One after another: a large file takes a moment to read.
    void (async () => {
      for (const { id, file } of added) {
        const tags = await readTags(file);
        update(id, ({ details }) => ({
          details: withTags(details, tags, titleFromName(file.name), genres.data ?? []),
          artwork: tags.picture ?? null,
        }));
      }
    })();
  }

  async function addCsv([file]: File[]) {
    if (!file) return;
    const rows = parseCsv(await file.text());
    const byFile = new Map(rows.map((row) => [(row.file ?? '').toLowerCase(), row]));
    let found = 0;
    const next = items.map((item) => {
      const row = item.status.step === 'review' && byFile.get(item.file.name.toLowerCase());
      if (!row) return item;
      found++;
      return {
        ...item,
        details: { ...item.details, ...fromCsvRow(row, genres.data ?? []) },
        problems: {},
      };
    });
    setItems(next);
    showToast(
      found > 0
        ? { message: `Details added to ${count(found, 'song')}` }
        : {
            tone: 'error',
            message: 'No line of this CSV names one of the chosen files in its “file” column.',
          },
    );
  }

  async function send(item: Item, existing?: Transfer) {
    const transfer = existing ?? Transfer.song(toInput(item.details), item.file, item.artwork);
    const stop = new AbortController();
    running.current.set(item.id, { transfer, stop });
    try {
      await transfer.run((status) => {
        update(item.id, { status });
      }, stop.signal);
      running.current.delete(item.id);
      update(item.id, { status: { step: 'done' } });
    } catch (error) {
      if (isCancelled(error)) return;
      const message = error instanceof UploadError ? error.message : problemText(error);
      update(item.id, { status: { step: 'failed', message } });
    }
  }

  async function work() {
    for (let item = queue.current.shift(); item; item = queue.current.shift()) await send(item);
  }

  async function start() {
    const mode = check({ ...emptyDetails, ...publish }).publishAt;
    setPublishProblem(mode);
    const ready = items
      .filter(({ status }) => status.step === 'review')
      .map((item) => {
        const details = { ...item.details, ...publish };
        return { ...item, details, problems: check(details) };
      });
    const bad = ready.filter(({ problems }) => Object.keys(problems).some((field) => field !== 'publishAt'));
    setItems((all) => all.map((item) => ready.find(({ id }) => id === item.id) ?? item));
    if (mode || bad.length > 0) {
      if (bad.length > 0)
        showToast({
          tone: 'error',
          message: `${count(bad.length, 'song')} need more details.`,
        });
      return;
    }
    for (const { id } of ready) update(id, { status: { step: 'waiting' } });
    queue.current = ready;
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    void client.invalidateQueries();
  }

  function remove(item: Item) {
    queue.current = queue.current.filter(({ id }) => id !== item.id);
    const active = running.current.get(item.id);
    running.current.delete(item.id);
    active?.stop.abort();
    void active?.transfer.discard();
    setItems((all) => all.filter(({ id }) => id !== item.id));
  }

  const review = items.filter(({ status }) => status.step === 'review');
  const done = items.filter(({ status }) => status.step === 'done').length;
  return (
    <div className="space-y-4">
      <FileDrop
        label="Select multiple audio files"
        accept={AUDIO_ACCEPT}
        multiple
        disabled={busy}
        className="p-10"
        onFiles={add}
      >
        <span className="mb-3 grid size-14 place-items-center rounded-full bg-raised">
          <Add className="size-7.5 text-accent" />
        </span>
        <span className="text-title-md">Select multiple audio files</span>
        <span className="mt-1 text-body-sm text-muted">Upload up to {MAX_FILES} tracks at once with CSV metadata</span>
      </FileDrop>
      {refused.length > 0 && (
        <ul role="alert" className="space-y-1 text-body-sm text-error">
          {refused.map((text) => (
            <li key={text} className="flex items-start gap-1.5">
              <CircleAlert className="size-4 shrink-0" />
              {text}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <FileButton
          label="Add details from a CSV file"
          accept=".csv,text/csv"
          disabled={review.length === 0 || busy}
          onFiles={(files) => void addCsv(files)}
          className={cx(
            'min-h-touch gap-2 rounded-full border border-raised bg-bar px-4 text-label-lg over:bg-raised',
            (review.length === 0 || busy) && 'opacity-45',
          )}
        >
          <Upload className="size-5" />
          Add CSV
        </FileButton>
        <Button
          variant="quiet"
          pill
          onClick={() => {
            saveFile(new Blob([csvTemplate], { type: 'text/csv' }), 'lowtide-songs.csv');
          }}
        >
          <Download className="size-5" />
          CSV template
        </Button>
      </div>
      {items.length > 0 && (
        <div className="grid items-start gap-4 desk:grid-cols-[1fr_20rem]">
          <ul aria-label="Songs to upload" className="space-y-2.5">
            {items.map((item) => (
              <BulkItem
                key={item.id}
                item={item}
                genres={genres.data ?? []}
                onChange={(change) => {
                  update(item.id, ({ details }) => ({
                    details: { ...details, ...change },
                    problems: {},
                  }));
                }}
                onRemove={() => {
                  remove(item);
                }}
                onRetry={() => {
                  void send(item, running.current.get(item.id)?.transfer).then(() => client.invalidateQueries());
                }}
              />
            ))}
          </ul>
          {review.length > 0 && (
            <PublishOptions
              value={publish}
              problem={publishProblem}
              onChange={(change) => {
                setPublish({ ...publish, ...change });
                setPublishProblem(undefined);
              }}
            />
          )}
        </div>
      )}
      {active && items.length > 0 && (
        <Footer>
          <div className="flex items-center gap-3">
            <p role="status" className="min-w-0 flex-1 text-label-md text-muted">
              {busy || done > 0 ? `${String(done)} of ${String(items.length)} ready` : count(items.length, 'song')}
            </p>
            {review.length > 0 ? (
              <button
                type="button"
                disabled={busy}
                className={cx(footerButton, 'bg-accent font-bold text-on-accent over:opacity-90')}
                onClick={() => void start()}
              >
                Upload {count(review.length, 'song')}
              </button>
            ) : (
              !busy && (
                <Link
                  to="/admin/songs"
                  className={cx(
                    footerButton,
                    'grid place-items-center bg-accent font-bold text-on-accent over:opacity-90',
                  )}
                >
                  Go to songs
                </Link>
              )
            )}
          </div>
        </Footer>
      )}
    </div>
  );
}

type BulkItemProps = {
  item: Item;
  genres: readonly { id: string; slug: string; name: string }[];
  onChange: (change: Partial<Details>) => void;
  onRemove: () => void;
  onRetry: () => void;
};

function BulkItem({ item, genres, onChange, onRemove, onRetry }: BulkItemProps) {
  const { details, problems, status, file } = item;
  const editing = status.step === 'review';
  return (
    <li className={cx(panel, 'space-y-3 p-3')}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-title-sm">{editing ? file.name : details.title}</p>
          <p className="truncate text-label-sm text-muted">
            {editing ? formatBytes(file.size) : `${details.artist} • ${file.name}`}
          </p>
        </div>
        {status.step === 'waiting' && <Badge tone="neutral">Waiting</Badge>}
        {status.step === 'processing' && <Badge tone="info">Preparing</Badge>}
        {status.step === 'done' && (
          <span className="flex items-center gap-1 text-label-md text-accent">
            <CircleCheck className="size-5" />
            Ready
          </span>
        )}
        {status.step === 'failed' && (
          <IconButton icon={RotateCw} label={`Try ${details.title} again`} onClick={onRetry} />
        )}
        {status.step !== 'done' && (
          <IconButton
            icon={X}
            label={editing || status.step === 'failed' ? `Remove ${file.name}` : `Cancel ${details.title}`}
            className="-mr-1"
            onClick={onRemove}
          />
        )}
      </div>
      {status.step === 'sending' && (
        <ProgressBar value={status.percent} label={`Upload of ${details.title}`} size="md" />
      )}
      {status.step === 'failed' && (
        <p role="alert" className="text-body-sm text-error">
          {status.message}
        </p>
      )}
      {editing && (
        <div className="grid gap-3 tablet:grid-cols-3">
          <TextField
            label="Title"
            required
            background="bar"
            maxLength={200}
            value={details.title}
            error={problems.title}
            onChange={(event) => {
              onChange({ title: event.target.value });
            }}
          />
          <TextField
            label="Artist"
            required
            background="bar"
            maxLength={200}
            value={details.artist}
            error={problems.artist}
            onChange={(event) => {
              onChange({ artist: event.target.value });
            }}
          />
          <SelectField
            label="Genre"
            required
            background="bar"
            value={details.genre}
            error={problems.genre}
            onChange={(event) => {
              onChange({ genre: event.target.value });
            }}
          >
            <option value="" disabled>
              Choose
            </option>
            {genres.map((genre) => (
              <option key={genre.id} value={genre.slug}>
                {genre.name}
              </option>
            ))}
          </SelectField>
        </div>
      )}
    </li>
  );
}

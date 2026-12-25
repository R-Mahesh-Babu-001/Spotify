import { useQuery } from '@tanstack/react-query';
import { type ComponentProps, type ReactNode, useId } from 'react';
import { TextArea, TextField } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { useDebounced } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import { nowInput } from '@/lib/dates';
import { panel } from '../admin-page';
import { type Details, moodNames, type Problems, type PublishMode } from './details';
import { GenreField } from './genre-field';

type Change = (change: Partial<Details>) => void;
type FieldsProps = { value: Details; onChange: Change; problems: Problems };

/** Offers names that already exist, so that one artist is not written in two ways, and says when a name is new. */
function NameField({
  kind,
  value,
  onChange,
  ...field
}: Pick<ComponentProps<typeof TextField>, 'label' | 'required' | 'size' | 'placeholder' | 'error'> & {
  kind: 'artists' | 'albums';
  value: string;
  onChange: (name: string) => void;
}) {
  const id = useId();
  const typed = value.trim();
  const q = useDebounced(typed, 300);
  const { data } = useQuery({
    queryKey: ['admin', 'catalog', kind, 'suggest', q],
    enabled: q.length > 0,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/catalog/{kind}', {
          params: { path: { kind }, query: { q, limit: 6 } },
        }),
      ),
  });
  const isNew =
    typed !== '' && typed === q && data?.items.every((item) => item.name.toLowerCase() !== typed.toLowerCase());
  return (
    <>
      <TextField
        {...field}
        maxLength={200}
        autoComplete="off"
        list={id}
        value={value}
        hint={isNew ? `New ${kind === 'artists' ? 'artist' : 'album'}, added with this song` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <datalist id={id}>
        {data?.items.map((item) => (
          <option key={item.id} value={item.name} />
        ))}
      </datalist>
    </>
  );
}

export function SongFields({ value, onChange, problems }: FieldsProps) {
  const moods = [...new Set([...moodNames, ...value.moods])];
  return (
    <>
      <section aria-label="Required details" className="space-y-4">
        <h2 className="text-title-sm">Required Details</h2>
        <TextField
          label="Song title"
          required
          size="lg"
          placeholder="Enter the song title"
          maxLength={200}
          value={value.title}
          error={problems.title}
          onChange={(event) => {
            onChange({ title: event.target.value });
          }}
        />
        <NameField
          kind="artists"
          label="Artist"
          required
          size="lg"
          placeholder="Enter the artist name"
          value={value.artist}
          error={problems.artist}
          onChange={(artist) => {
            onChange({ artist });
          }}
        />
        <GenreField
          size="lg"
          value={value.genre}
          error={problems.genre}
          onChange={(genre) => {
            onChange({ genre });
          }}
        />
      </section>

      <section aria-label="Optional metadata" className="space-y-4 border-t border-raised pt-2">
        <h2 className="text-title-sm">Optional Metadata</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <NameField
              kind="albums"
              label="Album"
              placeholder="Album title"
              value={value.album}
              onChange={(album) => {
                onChange({ album });
              }}
            />
          </div>
          <TextField
            label="Language"
            placeholder="English"
            maxLength={40}
            value={value.language}
            onChange={(event) => {
              onChange({ language: event.target.value });
            }}
          />
        </div>
        <TextField
          label="Featured artists"
          placeholder="Separate multiple artists with commas"
          maxLength={300}
          value={value.featured}
          onChange={(event) => {
            onChange({ featured: event.target.value });
          }}
        />
        <div role="group" aria-label="Mood tags" className="space-y-2">
          <span aria-hidden="true" className="block text-label-md text-muted">
            Mood tags
          </span>
          <div className="flex flex-wrap gap-2">
            {moods.map((mood) => {
              const chosen = value.moods.includes(mood);
              return (
                <button
                  key={mood}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => {
                    onChange({
                      moods: chosen ? value.moods.filter((item) => item !== mood) : [...value.moods, mood],
                    });
                  }}
                  className={cx(
                    'relative rounded-full px-3.5 py-1.5 text-label-md transition before:absolute before:inset-x-0 before:-inset-y-2 active:scale-95',
                    chosen ? 'bg-ink text-stage' : 'border border-raised bg-surface over:bg-raised',
                  )}
                >
                  {mood}
                </button>
              );
            })}
          </div>
        </div>
        <TextField
          label="Release date"
          type="date"
          value={value.releaseDate}
          onChange={(event) => {
            onChange({ releaseDate: event.target.value });
          }}
        />
        <TextArea
          label="Lyrics"
          placeholder="Paste synchronized or plain lyrics..."
          rows={3}
          maxLength={50_000}
          value={value.lyrics}
          onChange={(event) => {
            onChange({ lyrics: event.target.value });
          }}
        />
        <TextField
          label="Credits"
          placeholder="Producer, mixing, mastering..."
          maxLength={5000}
          value={value.credits}
          onChange={(event) => {
            onChange({ credits: event.target.value });
          }}
        />
      </section>
    </>
  );
}

export function SongSwitches({ value, onChange }: { value: Details; onChange: Change }) {
  return (
    <section aria-label="Options" className={cx(panel, 'space-y-4 p-4')}>
      <Switch
        small
        label="Explicit content"
        hint="Mark track with E badge"
        checked={value.explicit}
        onChange={(explicit) => {
          onChange({ explicit });
        }}
      />
      <div className="h-px bg-raised" />
      <Switch
        small
        label="Feature on Home"
        hint="Highlight in New Releases"
        checked={value.featureOnHome}
        onChange={(featureOnHome) => {
          onChange({ featureOnHome });
        }}
      />
      <div className="h-px bg-raised" />
      <Switch
        small
        label="Allow downloads"
        hint="Enable offline listening"
        checked={value.allowDownload}
        onChange={(allowDownload) => {
          onChange({ allowDownload });
        }}
      />
    </section>
  );
}

const modes: { value: PublishMode; label: string; note: string }[] = [
  { value: 'now', label: 'Publish now', note: 'Immediate' },
  { value: 'schedule', label: 'Schedule', note: 'Set date & time' },
  { value: 'draft', label: 'Save as draft', note: 'Private' },
  { value: 'hidden', label: 'Hidden', note: 'Not shown to listeners' },
];

type PublishProps = {
  value: Pick<Details, 'mode' | 'publishAt'>;
  onChange: (change: Partial<Pick<Details, 'mode' | 'publishAt'>>) => void;
  problem?: string | undefined;
  /** Only songs that exist can be hidden. */
  exists?: boolean;
};

export function PublishOptions({ value, onChange, problem, exists = false }: PublishProps) {
  const name = useId();
  return (
    <fieldset className="space-y-3">
      <legend className="mb-3 text-title-sm">Publishing Options</legend>
      <div className="space-y-2">
        {modes
          .filter((mode) => exists || mode.value !== 'hidden')
          .map((mode): ReactNode => {
            const chosen = value.mode === mode.value;
            return (
              <label
                key={mode.value}
                className={cx(
                  'flex cursor-pointer items-center justify-between rounded-panel border bg-surface p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
                  chosen ? 'border-accent' : 'border-raised over:border-control',
                )}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name={name}
                    className="peer sr-only"
                    checked={chosen}
                    onChange={() => {
                      onChange({ mode: mode.value });
                    }}
                  />
                  <span
                    aria-hidden="true"
                    className={cx(
                      'grid size-5 place-items-center rounded-full border-2',
                      chosen ? 'border-accent' : 'border-muted',
                    )}
                  >
                    {chosen && <span className="size-2.5 rounded-full bg-accent" />}
                  </span>
                  <span className="text-title-sm">{exists && mode.value === 'now' ? 'Published' : mode.label}</span>
                </span>
                <span className={cx('text-label-sm', chosen ? 'text-accent' : 'text-muted')}>
                  {exists && mode.value === 'now' ? 'Visible to everyone' : mode.note}
                </span>
              </label>
            );
          })}
      </div>
      {value.mode === 'schedule' && (
        <TextField
          label="Date and time"
          type="datetime-local"
          required
          hint="India time (Asia/Kolkata)"
          min={nowInput()}
          value={value.publishAt}
          error={problem}
          onChange={(event) => {
            onChange({ publishAt: event.target.value });
          }}
        />
      )}
    </fieldset>
  );
}

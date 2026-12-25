import { useQueryClient } from '@tanstack/react-query';
import { type ComponentProps, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { Add } from '@/components/ui/icons';
import { genresKey, useGenres } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { problemText, useAction } from '../use-admin';
import { findGenre, type Genre } from './details';

type GenreFieldProps = Pick<ComponentProps<typeof SelectField>, 'size' | 'background' | 'error'> & {
  /** The slug */
  value: string;
  onChange: (slug: string) => void;
};

/** Chooses a genre, or makes a new one without leaving the form. */
export function GenreField({ value, onChange, ...look }: GenreFieldProps) {
  const client = useQueryClient();
  const genres = useGenres();
  const [name, setName] = useState<string | null>(null);
  const none = genres.data?.length === 0;
  const adding = name !== null || none;
  const wanted = (name ?? '').trim();

  const add = useAction(
    async () => {
      const known = findGenre(genres.data ?? [], wanted);
      if (known) return known;
      await unwrap(
        api.POST('/api/v1/admin/catalog/{kind}', { params: { path: { kind: 'genres' } }, body: { name: wanted } }),
      );
      await client.refetchQueries({ queryKey: genresKey });
      return findGenre(client.getQueryData<Genre[]>(genresKey) ?? [], wanted);
    },
    {
      quiet: true,
      success: `${wanted} is ready to use`,
      onSuccess: (slug) => {
        onChange(slug);
        setName(null);
      },
    },
  );
  const submit = () => {
    if (wanted && !add.isPending) add.mutate();
  };

  return (
    <div className="space-y-2">
      <SelectField
        {...look}
        label="Genre"
        required
        value={value}
        hint={none ? 'There are no genres yet. Add the first one below.' : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="" disabled>
          Select primary genre
        </option>
        {genres.data?.map((genre) => (
          <option key={genre.id} value={genre.slug}>
            {genre.name}
          </option>
        ))}
      </SelectField>
      {adding ? (
        <div
          role="group"
          aria-label="Add a genre"
          className="flex items-end gap-2"
        >
          <div className="min-w-0 flex-1">
            <TextField
              {...look}
              label="New genre"
              placeholder="Enter the genre name"
              maxLength={80}
              autoComplete="off"
              value={name ?? ''}
              error={undefined}
              onChange={(event) => {
                setName(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault(); // Adds the genre. It must not send the form around it.
                submit();
              }}
            />
          </div>
          <Button variant="secondary" disabled={!wanted} loading={add.isPending} onClick={submit}>
            Add
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setName('');
          }}
          className="relative inline-flex items-center gap-1 rounded-art text-label-md text-accent before:absolute before:-inset-x-2 before:-inset-y-3.5 over:underline"
        >
          <Add className="size-4.5" />
          New genre
        </button>
      )}
      {add.isError && (
        <p role="alert" className="text-body-sm text-error">
          {problemText(add.error)}
        </p>
      )}
    </div>
  );
}

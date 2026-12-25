import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { type Details, emptyDetails } from './details';
import { SongFields } from './song-fields';

let genres: { id: string; slug: string; name: string; artwork: null }[];
const sent = vi.fn();
const submitted = vi.fn();

beforeEach(() => {
  genres = [];
  sent.mockClear();
  submitted.mockClear();
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (path === '/api/v1/genres') return Response.json(genres);
    if (request.method === 'POST') {
      const { name } = (await request.json()) as { name: string };
      sent(path, name);
      genres = [...genres, { id: name, slug: name.toLowerCase(), name, artwork: null }];
      return Response.json({ id: name, name, song_count: 0, artwork: null }, { status: 201 });
    }
    return Response.json({ items: [{ id: '1', name: 'Known Artist' }], next_cursor: null, total: 1 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function Form() {
  const [value, setValue] = useState<Details>(emptyDetails);
  return (
    <QueryClientProvider client={createQueryClient()}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submitted();
        }}
      >
        <SongFields
          value={value}
          problems={{}}
          onChange={(change) => {
            setValue((current) => ({ ...current, ...change }));
          }}
        />
      </form>
    </QueryClientProvider>
  );
}

it('adds the very first genre inside the form, and chooses it', async () => {
  render(<Form />);
  await userEvent.type(await screen.findByLabelText('New genre'), 'Folk{Enter}');
  await vi.waitFor(() => {
    expect(screen.getByRole('combobox', { name: /^Genre/ })).toHaveValue('folk');
  });
  expect(sent).toHaveBeenCalledExactlyOnceWith('/api/v1/admin/catalog/genres', 'Folk');
  expect(submitted).not.toHaveBeenCalled();

  // The same name again chooses the genre that exists.
  await userEvent.click(screen.getByRole('button', { name: 'New genre' }));
  await userEvent.type(screen.getByLabelText('New genre'), ' folk ');
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByRole('button', { name: 'New genre' })).toBeVisible();
  expect(sent).toHaveBeenCalledOnce();
});

it('says when an artist or album is new', async () => {
  render(<Form />);
  await userEvent.type(screen.getByLabelText(/^Artist/), 'Somebody');
  expect(await screen.findByText('New artist, added with this song')).toBeVisible();
  await userEvent.clear(screen.getByLabelText(/^Artist/));
  await userEvent.type(screen.getByLabelText(/^Artist/), 'known artist');
  await vi.waitFor(() => {
    expect(screen.queryByText('New artist, added with this song')).toBeNull();
  });
  await userEvent.type(screen.getByLabelText('Album'), 'First');
  expect(await screen.findByText('New album, added with this song')).toBeVisible();
});

import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { UploadPage } from './upload-page';

vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  readTags: () => Promise.resolve({ artist: 'Nadia Vance', genre: 'folk' }),
  readPeaks: () => Promise.resolve(null),
}));

/** Storage that answers when the test says so. */
class Storage {
  static requests: Storage[] = [];
  upload: { onprogress?: (event: { loaded: number }) => void } = {};
  status = 200;
  aborted = false;
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  open() {}
  setRequestHeader() {}
  send() {
    Storage.requests.push(this);
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
}

let calls: string[];
let states: Record<string, Record<string, unknown>>;
let created: number;
/** Holds back the answer to a new song. */
let slowly: Promise<void> | null;

const json = (status: number, body: unknown) => Response.json(body, { status });
const song = (id: string) => ({ id, title: id, artist: { name: 'Nadia Vance' }, processing_status: 'processing', ...states[id] });

beforeEach(() => {
  calls = [];
  states = {};
  created = 0;
  slowly = null;
  Storage.requests = [];
  vi.stubGlobal('XMLHttpRequest', Storage);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
  vi.stubGlobal('fetch', (request: Request) => {
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    if (request.method !== 'GET') calls.push(`${request.method} ${path}`);
    if (path === '/genres') return Promise.resolve(json(200, [{ id: '1', slug: 'folk', name: 'Folk', artwork: null }]));
    if (path === '/admin/songs' && request.method === 'POST') {
      const id = `song-${String(++created)}`;
      const audio = { url: 'https://storage.test/x', headers: {} };
      const answer = json(201, { song: song(id), audio, artwork: null, expires_in: 900 });
      return new Promise((resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          reject(new DOMException('Cancelled', 'AbortError'));
        });
        void Promise.resolve(slowly).then(() => {
          resolve(answer);
        });
      });
    }
    const id = /^\/admin\/songs\/(song-\d+)/.exec(path)?.[1];
    if (id && request.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
    if (id) return Promise.resolve(json(200, song(id)));
    return Promise.resolve(json(200, { items: [], next_cursor: null, total: 0 }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function open() {
  const router = createMemoryRouter(
    [
      {
        path: '/admin/upload',
        element: (
          <>
            <Link to="/admin/songs">Songs</Link>
            <UploadPage />
          </>
        ),
      },
      { path: '/admin/songs', element: <h1>All songs</h1> },
    ],
    { initialEntries: ['/admin/upload'] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const file = (name: string) => new File(['sound'], name, { type: 'audio/mpeg' });
const leave = () => userEvent.click(screen.getByRole('link', { name: 'Songs' }));
const deleted = () => calls.filter((call) => call.startsWith('DELETE'));
const arrive = (index: number) => {
  act(() => {
    Storage.requests[index]?.onload?.();
  });
};
const sending = (count: number) =>
  waitFor(() => {
    expect(Storage.requests).toHaveLength(count);
  });

async function sendOne() {
  open();
  await userEvent.upload(await screen.findByLabelText('Choose an audio file'), file('Low Tide.mp3'));
  await waitFor(() => {
    expect(screen.getByLabelText(/^Artist/)).toHaveValue('Nadia Vance');
  });
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await sending(1);
}

it('asks before leaving while a song is being sent', async () => {
  await sendOne();
  await leave();
  expect(await screen.findByRole('dialog', { name: 'Leave this page?' })).toBeInTheDocument();
  expect(deleted()).toEqual([]);

  await userEvent.click(screen.getByRole('button', { name: 'Stay here' }));
  expect(screen.getByText('Uploading Low Tide')).toBeInTheDocument();
  expect(Storage.requests[0]?.aborted).toBe(false);

  await leave();
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }));
  expect(await screen.findByText('All songs')).toBeInTheDocument();
  expect(Storage.requests[0]?.aborted).toBe(true);
  await waitFor(() => {
    expect(deleted()).toEqual(['DELETE /admin/songs/song-1']);
  });
});

it('lets a song that has arrived go on in the background', async () => {
  await sendOne();
  arrive(0);
  await screen.findByText(/^Preparing Low Tide/);
  await leave();
  expect(await screen.findByText('All songs')).toBeInTheDocument();
  await waitFor(() => {
    expect(calls).toContain('POST /admin/songs/song-1/complete');
  });
  expect(deleted()).toEqual([]);
});

it('keeps a song whose preparation failed', async () => {
  states['song-1'] = { processing_status: 'failed', failure_detail: 'It broke.', can_retry: true };
  await sendOne();
  arrive(0);
  expect(await screen.findByText('It broke.', undefined, { timeout: 3000 })).toBeInTheDocument();
  await leave();
  expect(await screen.findByText('All songs')).toBeInTheDocument();
  expect(deleted()).toEqual([]);
});

it('stops the songs of a bulk upload that were not sent, and keeps the others', async () => {
  open();
  await userEvent.click(screen.getByRole('button', { name: 'Bulk upload' }));
  await userEvent.upload(screen.getByLabelText('Select multiple audio files'), ['a.mp3', 'b.mp3', 'c.mp3'].map(file));
  await waitFor(() => {
    expect(screen.getAllByDisplayValue('Nadia Vance')).toHaveLength(3);
  });
  await userEvent.click(screen.getByRole('button', { name: /^Upload 3/ }));
  await sending(2);
  arrive(0);
  await screen.findByText('Preparing');

  await leave();
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }));
  expect(await screen.findByText('All songs')).toBeInTheDocument();
  await waitFor(() => {
    expect(deleted()).toEqual(['DELETE /admin/songs/song-2']);
  });
  // The first song is done now. The third one must not start where nobody sees it.
  states['song-1'] = { processing_status: 'ready' };
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(calls.filter((call) => call === 'POST /admin/songs')).toHaveLength(2);
});

it('offers another file, not another try, when the same file would fail again', async () => {
  states['song-1'] = { processing_status: 'failed', failure_detail: 'Already in the catalog.', can_retry: false };
  await sendOne();
  arrive(0);
  expect(await screen.findByText('Already in the catalog.', undefined, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
  expect(screen.getByLabelText('Choose another audio file')).toBeEnabled();
  expect(screen.getByLabelText(/^Artist/)).toHaveValue('Nadia Vance');
  await waitFor(() => {
    expect(deleted()).toEqual(['DELETE /admin/songs/song-1']);
  });
});

it('tries again when the server can', async () => {
  states['song-1'] = { processing_status: 'failed', failure_detail: 'It broke.', can_retry: true };
  await sendOne();
  arrive(0);
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 }));
  await waitFor(() => {
    expect(calls).toContain('POST /admin/songs/song-1/retry');
  });
});

it('takes back a song that the server was still creating', async () => {
  let answer = () => {};
  slowly = new Promise((resolve) => {
    answer = resolve;
  });
  open();
  await userEvent.upload(await screen.findByLabelText('Choose an audio file'), file('Low Tide.mp3'));
  await waitFor(() => {
    expect(screen.getByLabelText(/^Artist/)).toHaveValue('Nadia Vance');
  });
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => {
    expect(created).toBe(1);
  });
  await leave();
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }));
  expect(await screen.findByText('All songs')).toBeInTheDocument();
  answer();
  await waitFor(() => {
    expect(deleted()).toEqual(['DELETE /admin/songs/song-1']);
  });
  expect(Storage.requests).toHaveLength(0);
});

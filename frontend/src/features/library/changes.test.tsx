import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { useToastStore } from '@/components/ui/toast-store';
import { collectionKey } from '@/features/collection/use-collection';
import { createQueryClient } from '@/lib/query-client';
import { useIsLiked, useToggleLike } from './likes';
import { PlaylistForm } from './playlist-form';
import { removeSong, useChangeSongs, useCreatePlaylist } from './playlists';

const track = (id: string): TrackSummary => ({
  id, title: id, artists: [], album: null, durationMs: 200_000, explicit: false, available: true, artwork: null,
});
let liked: string[];
let answerList: (() => void) | undefined;
let offline: boolean;

beforeEach(() => {
  liked = ['old'];
  answerList = undefined;
  offline = false;
  useToastStore.setState({ toasts: [] });
  vi.stubGlobal('fetch', async (request: Request) => {
    if (offline) throw new TypeError('Failed to fetch');
    if (request.method === 'GET') {
      const list = [...liked];
      // The first list is slow: it answers when the test says so, with what was true when it was asked.
      if (!answerList) {
        await new Promise<void>((resolve) => {
          answerList = resolve;
        });
      }
      return Response.json(list);
    }
    const id = request.url.split('/').at(-1) ?? '';
    liked = request.method === 'PUT' ? [id, ...liked] : liked.filter((other) => other !== id);
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const client = () => {
  const queries = createQueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queries}>{children}</QueryClientProvider>
  );
};
const hearts = () =>
  renderHook(() => ({ old: useIsLiked('old'), fresh: useIsLiked('fresh'), toggle: useToggleLike() }), {
    wrapper: client(),
  }).result;

it('keeps the other hearts when a song is liked before the list has loaded', async () => {
  const result = hearts();
  act(() => {
    result.current.toggle(track('fresh'));
  });
  await waitFor(() => {
    expect(liked).toContain('fresh');
  });
  answerList?.();
  await waitFor(() => {
    expect(result.current).toMatchObject({ old: true, fresh: true });
  });
});

it('shows a like at once when the list is known, and takes it back when it can’t be saved', async () => {
  const result = hearts();
  await waitFor(() => {
    expect(answerList).toBeDefined();
  });
  answerList?.();
  await waitFor(() => {
    expect(result.current.old).toBe(true);
  });
  offline = true;
  onlineManager.setOnline(false);
  act(() => {
    result.current.toggle(track('fresh'));
  });
  await waitFor(() => {
    expect(useToastStore.getState().toasts[0]?.message).toMatch(/Couldn’t save your like/);
  });
  expect(result.current).toMatchObject({ old: true, fresh: false });
});

it('says at once that a playlist can’t be created without a connection', async () => {
  offline = true;
  onlineManager.setOnline(false);
  const Wrapper = client();
  function NewPlaylist() {
    const create = useCreatePlaylist();
    return (
      <PlaylistForm
        heading="New playlist"
        submitLabel="Create"
        onSubmit={async (details) => {
          await create.mutateAsync({ details });
        }}
        onClose={() => undefined}
      />
    );
  }
  render(<NewPlaylist />, { wrapper: Wrapper });
  await userEvent.type(screen.getByLabelText('Name'), 'Rainy days');
  await userEvent.click(screen.getByRole('button', { name: /^Create/ }));
  expect(await screen.findByText(/Check your connection/)).toBeInTheDocument();
});

it('puts a playlist back when none of several changes could be saved', async () => {
  offline = true;
  onlineManager.setOnline(false);
  const queries = createQueryClient();
  const key = collectionKey('playlist', 'p1');
  queries.setQueryData(key, { songs: ['a', 'b', 'c'].map(track) });
  const { result } = renderHook(() => useChangeSongs('p1'), {
    wrapper: ({ children }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>,
  });
  const titles = () => queries.getQueryData<{ songs: TrackSummary[] }>(key)?.songs.map(({ id }) => id);
  act(() => {
    result.current.mutate({ songs: ['b', 'c'].map(track), save: () => removeSong('p1', 'a'), failed: 'No.' });
    result.current.mutate({ songs: ['c'].map(track), save: () => removeSong('p1', 'b'), failed: 'No.' });
  });
  await waitFor(() => {
    expect(useToastStore.getState().toasts).toHaveLength(2);
  });
  await waitFor(() => {
    expect(titles()).toEqual(['a', 'b', 'c']);
  });
});

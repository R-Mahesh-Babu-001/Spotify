import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrackSummary } from '@/components/music/types';
import { useToastStore } from '@/components/ui/toast-store';
import { createQueryClient } from '@/lib/query-client';
import { useIsLiked, useToggleLike } from './likes';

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

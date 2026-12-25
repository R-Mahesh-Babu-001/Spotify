import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { player } from '@/features/player/player-engine';
import { useSession } from '@/lib/api/session';
import { createQueryClient } from '@/lib/query-client';
import { routes } from './routes';

const session = {
  access_token: 'token',
  token_type: 'bearer',
  expires_in: 900,
  user: { id: 'u1', email: 'mira@example.com', display_name: 'Mira', role: 'user' },
};
const song = (id: string, title: string) => ({
  id,
  title,
  artist: { id: 'a1', name: 'Aria Chen' },
  album: null,
  genre: null,
  duration_ms: 60_000,
  explicit: false,
  artwork: null,
});
const home = [
  { id: 'recent', kind: 'recently_played', title: 'Recently played', songs: [song('1', 'Midnight Echoes')], playlists: [] },
  { id: 'trending', kind: 'trending', title: 'Trending now', songs: [song('2', 'Analog Dreams')], playlists: [] },
];
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let answers: Record<string, () => Response>;

beforeEach(() => {
  useSession.setState({ status: 'checking', user: null });
  answers = {
    '/api/v1/auth/refresh': () => json(200, session),
    '/api/v1/home': () => json(200, home),
  };
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', (input: RequestInfo) => {
    const path = new URL(input instanceof Request ? input.url : input, location.origin).pathname;
    return Promise.resolve(answers[path]?.() ?? json(404, {}));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const loggedOut = () => json(401, { code: 'unauthorized', detail: 'Log in.' });

it('asks for a login first, then goes to the page that was asked for', async () => {
  answers['/api/v1/auth/refresh'] = loggedOut;
  answers['/api/v1/auth/login'] = () => json(200, session);
  const router = open('/library');
  await userEvent.type(await screen.findByLabelText('Email', {}, { timeout: 5000 }), 'mira@example.com');
  await userEvent.type(screen.getByLabelText('Password'), 'long enough');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/library');
  });
});

it.each(['//evil.example', '/\\evil.example', 'https://evil.example'])(
  'never leaves the app after login: %s',
  async (next) => {
    const router = open(`/login?next=${encodeURIComponent(next)}`);
    await waitFor(() => {
      expect(router.state.location).toMatchObject({ pathname: '/', search: '' });
    });
  },
);

it('shows what is wrong with a login', async () => {
  answers['/api/v1/auth/refresh'] = loggedOut;
  answers['/api/v1/auth/login'] = () => json(401, { code: 'x', detail: 'The email or password is wrong.' });
  open('/login');
  await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));
  expect(await screen.findByText('Enter a valid email address.')).toBeVisible();
  await userEvent.type(screen.getByLabelText('Email'), 'mira@example.com');
  await userEvent.type(screen.getByLabelText('Password'), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is wrong.');
});

it('plays a song from Home', async () => {
  const play = vi.spyOn(player, 'playTracks').mockImplementation(() => undefined);
  open('/');
  await userEvent.click(await screen.findByRole('button', { name: /Analog Dreams/ }));
  expect(play).toHaveBeenCalledWith([expect.objectContaining({ id: '2' })], 0, 'trending');
  expect(screen.getByRole('link', { name: 'See all: Trending now' })).toHaveAttribute('href', '/section/trending');
});

it('Home explains when there is no music, and can try again after an error', async () => {
  answers['/api/v1/home'] = () => json(500, {});
  open('/');
  const retry = await screen.findByRole('button', { name: 'Try again' });
  answers['/api/v1/home'] = () => json(200, []);
  await userEvent.click(retry);
  expect(await screen.findByText('No music yet')).toBeVisible();
});

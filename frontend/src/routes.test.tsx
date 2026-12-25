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

// The first test also compiles all the pages it opens, which is slow on a busy computer.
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
}, 20_000);

it.each(['//evil.example', '/\\evil.example', 'https://evil.example'])(
  'never leaves the app after login: %s',
  async (next) => {
    const router = open(`/login?next=${encodeURIComponent(next)}`);
    await waitFor(() => {
      expect(router.state.location).toMatchObject({ pathname: '/', search: '' });
    });
  },
);

it.each(['/', '/login'])('shows the login page to somebody new, also when the server does not answer: %s', async (path) => {
  localStorage.clear();
  answers['/api/v1/auth/refresh'] = () => json(500, {});
  open(path);
  expect(await screen.findByLabelText('Email')).toBeVisible();
  expect(screen.queryByText(/isn’t answering|offline/)).not.toBeInTheDocument();
});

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
  expect(play).toHaveBeenCalledWith([expect.objectContaining({ id: '2' })], 0, {
    kind: 'section',
    id: 'trending',
    title: 'Trending now',
  });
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

const playlist = {
  kind: 'playlist', id: 'p1', title: 'Slow Sunday', subtitle: null, description: null, artwork: null,
  is_mine: true, is_public: false, songs: [song('1', 'Midnight Echoes'), song('2', 'Analog Dreams')],
};

it('puts a like back with a message when it cannot be saved', async () => {
  answers['/api/v1/playlists/p1'] = () => json(200, playlist);
  answers['/api/v1/likes/ids'] = () => json(200, []);
  answers['/api/v1/likes/1'] = () => json(500, {});
  open('/playlist/p1');
  await userEvent.click(await screen.findByRole('button', { name: 'Like Midnight Echoes' }));
  expect(await screen.findByText(/Couldn’t save your like/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Like Midnight Echoes' })).toHaveAttribute('aria-pressed', 'false');
});

it('explains a playlist that does not exist or cannot be loaded', async () => {
  answers['/api/v1/playlists/p1'] = () => json(500, {});
  answers['/api/v1/playlists/p2'] = () => json(404, { code: 'not_found', detail: 'This playlist does not exist.' });
  open('/playlist/p2');
  expect(await screen.findByText('This playlist does not exist.')).toBeVisible();
  open('/playlist/p1');
  expect(await screen.findByText('Couldn’t load this page')).toBeVisible();
});

it('shows the difference between nothing found and a failed search', async () => {
  answers['/api/v1/genres'] = () => json(200, []);
  answers['/api/v1/search'] = () => json(200, { songs: [], artists: [], albums: [] });
  open('/search?q=zzz');
  expect(await screen.findByText('Nothing found for “zzz”')).toBeVisible();
  answers['/api/v1/search'] = () => json(500, {});
  await userEvent.type(screen.getByRole('searchbox'), 'z');
  expect(await screen.findByText('Couldn’t search', {}, { timeout: 3000 })).toBeVisible();
});

it('invites to create the first playlist', async () => {
  answers['/api/v1/library'] = () => json(200, []);
  open('/library');
  expect(await screen.findByText('No playlists yet')).toBeVisible();
});

it('shows one message on every empty page, and no player before a song is played', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  answers['/api/v1/home'] = () => json(200, []);
  answers['/api/v1/genres'] = () => json(200, []);
  player.clear();
  const router = open('/');
  expect(await screen.findByText('No music yet')).toBeVisible();
  expect(screen.getByText('Check back soon.')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Now playing' })).toBeNull();
  await router.navigate('/search');
  expect(await screen.findByText('Nothing to search yet')).toBeVisible();
  expect(screen.queryByText('Browse genres')).toBeNull();
});

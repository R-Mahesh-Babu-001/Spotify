import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { StatusPage } from './status-page';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function renderPage() {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={client}>
      <StatusPage />
    </QueryClientProvider>,
  );
}

function reply(status: number, body: unknown) {
  return Promise.resolve(Response.json(body, { status }));
}

it('shows a loading state, then the running services', async () => {
  fetchMock.mockReturnValue(reply(200, { ready: true, checks: [{ name: 'database', ok: true }] }));
  renderPage();
  expect(screen.getByRole('status', { name: 'Checking services' })).toBeInTheDocument();
  expect(await screen.findByText('Everything is running.')).toBeInTheDocument();
  expect(screen.getByText('Database')).toBeInTheDocument();
});

it('shows which service is down when the API answers 503', async () => {
  fetchMock.mockReturnValue(reply(503, { ready: false, checks: [{ name: 'storage', ok: false }] }));
  renderPage();
  expect(await screen.findByText('Some services are unavailable.')).toBeInTheDocument();
  expect(screen.getByText('Unavailable')).toBeInTheDocument();
});

it('recovers with retry after the server could not be reached', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  renderPage();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  fetchMock.mockReturnValue(reply(200, { ready: true, checks: [] }));
  await userEvent.click(retry);
  expect(await screen.findByText('Everything is running.')).toBeInTheDocument();
});

it('asks once, and again only when told to', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fetchMock.mockImplementation(() => reply(200, { ready: true, checks: [] }));
  renderPage();
  expect(await screen.findByText('Everything is running.')).toBeInTheDocument();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
  await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

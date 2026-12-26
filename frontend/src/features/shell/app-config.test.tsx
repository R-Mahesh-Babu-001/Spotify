import { readFileSync } from 'node:fs';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { APP_NAME } from '@/lib/app-name';
import { createQueryClient } from '@/lib/query-client';

const answer = (name: string) => () =>
  Promise.resolve(Response.json({ app_name: name, logo: null, allow_signups: true, maintenance_mode: false, sends_email: true }));

/** The module as it is when the app opens. */
async function open() {
  vi.resetModules();
  const { AppTitle, appName, useAppConfig } = await import('./app-config');
  const Name = () => <h1>{useAppConfig().name}</h1>;
  const { unmount } = render(
    <QueryClientProvider client={createQueryClient()}>
      <AppTitle />
      <Name />
    </QueryClientProvider>,
  );
  return { appName, unmount };
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('shows the name from the settings everywhere, and remembers it without a connection', async () => {
  vi.stubGlobal('fetch', answer('Raaga Room'));
  const first = await open();
  expect(screen.getByRole('heading')).toHaveTextContent(APP_NAME);
  await waitFor(() => {
    expect(screen.getByRole('heading')).toHaveTextContent('Raaga Room');
  });
  expect(document.title).toBe('Raaga Room');
  expect(first.appName()).toBe('Raaga Room');
  first.unmount();

  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
  const second = await open();
  expect(screen.getByRole('heading')).toHaveTextContent('Raaga Room');
  expect(second.appName()).toBe('Raaga Room');
});

it('stores nothing while the name is the standard one', async () => {
  vi.stubGlobal('fetch', answer(APP_NAME));
  await open();
  await waitFor(() => {
    expect(document.title).toBe(APP_NAME);
  });
  expect(localStorage).toHaveLength(0);
});

it('has the same standard name as the server', () => {
  expect(readFileSync('../backend/app/core/config.py', 'utf8')).toContain(`APP_NAME = "${APP_NAME}"`);
});

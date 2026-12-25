import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it } from 'vitest';
import { useSession } from '@/lib/api/session';
import { type Role, RequireRole } from './access';

const show = (role: Role, needs: Role) => {
  const user = { id: '1', email: 'a@example.com', display_name: 'A', role, created_at: '2026-01-01T00:00:00Z' };
  useSession.setState({ status: 'in', user });
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<RequireRole needs={needs} />}>
          <Route index element={<p>Secret</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

it.each([
  ['user', 'viewer', false],
  ['viewer', 'viewer', true],
  ['viewer', 'editor', false],
  ['editor', 'owner', false],
  ['owner', 'editor', true],
] as const)('%s on a page for %s: %s', (role, needs, allowed) => {
  show(role, needs);
  expect(screen.queryByText('Secret') !== null).toBe(allowed);
  expect(screen.queryByText('You can’t open this page') !== null).toBe(!allowed);
});

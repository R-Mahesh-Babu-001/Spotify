import { expect, it } from 'vitest';
import { describeEntry } from './audit-text';

const entry = (action: string, target_name: string | null, details: Record<string, string> | null = null) => ({
  id: '1',
  actor_name: 'Alex',
  action,
  target_type: 'x',
  target_name,
  details,
  created_at: '2026-12-25T00:00:00Z',
});

it('writes what happened in words', () => {
  expect(describeEntry(entry('song.published', 'Midnight Pulse'))).toEqual({
    verb: 'published',
    target: 'Midnight Pulse',
    end: '',
    area: 'Catalog',
  });
  expect(describeEntry(entry('user.role_changed', 'Sora', { from: 'viewer', to: 'editor' }))).toMatchObject({
    target: 'Sora',
    end: 'to Editor',
    area: 'Team',
  });
  expect(describeEntry(entry('settings.updated', null)).target).toBe('the settings');
});

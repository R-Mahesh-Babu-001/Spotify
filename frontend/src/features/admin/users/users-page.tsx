import { useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Chips } from '@/components/ui/choice';
import { EmptyState } from '@/components/ui/empty-state';
import { Clock, MusicNote, Users } from '@/components/ui/icons';
import { SearchField } from '@/components/ui/search-field';
import { useDebounced } from '@/features/search/use-search';
import { api, unwrap } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import { formatAgo } from '@/lib/dates';
import { count, formatHours } from '@/lib/format';
import { roleNames } from '../access';
import { Loaded, MainHeader, PageBody, panel } from '../admin-page';
import { ShowMore } from '../show-more';
import type { Schemas } from '../use-admin';
import { usePages } from '../use-pages';
import { StateBadge } from './state-badge';

const filters = [
  { value: 'all', label: 'All' },
  { value: 'active_today', label: 'Active today' },
  { value: 'new', label: 'New' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'blocked', label: 'Blocked' },
] as const;
type Filter = (typeof filters)[number]['value'];

export function UsersPage() {
  // Kept in the address, so that going back from a person shows the same list.
  const [params, setParams] = useSearchParams();
  const text = params.get('q') ?? '';
  const show = filters.find(({ value }) => value === params.get('show'))?.value ?? 'all';
  const q = useDebounced(text.trim().slice(0, 100), 250);
  const box = useRef<HTMLDivElement>(null);

  const users = usePages(['admin', 'users', show, q], (cursor, signal) =>
    unwrap(
      api.GET('/api/v1/admin/users', {
        params: { query: { show, ...(q && { q }), ...(cursor && { cursor }) } },
        signal,
      }),
    ),
  );

  const change = (next: { q?: string; show?: Filter }) => {
    const all = { q: text, show, ...next };
    setParams(
      {
        ...(all.q && { q: all.q }),
        ...(all.show !== 'all' && { show: all.show }),
      },
      { replace: true, preventScrollReset: true },
    );
  };

  return (
    <>
      <MainHeader
        tag={<Badge tone="accent">Users</Badge>}
        onSearch={() => box.current?.querySelector('input')?.focus()}
      />
      <PageBody gap="sm">
        <h1 className="sr-only">Users</h1>
        <div ref={box}>
          <SearchField
            label="Search users by name or email"
            placeholder="Search users by name or email..."
            value={text}
            onValueChange={(value) => {
              change({ q: value });
            }}
            look="admin"
            maxLength={100}
            autoComplete="off"
          />
        </div>
        <div className="py-1">
          <Chips
            label="Filter users"
            options={filters}
            value={show}
            onChange={(value) => {
              change({ show: value });
            }}
          />
        </div>
        <Loaded query={users} what="the users" rowClass="h-23">
          {({ items }) =>
            items.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No users found"
                message={q ? `Nobody matches “${q}” here.` : 'Nobody matches this filter right now.'}
              />
            ) : (
              <>
                <ul aria-label="Users" className="grid gap-3 desk:grid-cols-2">
                  {items.map((user) => (
                    <UserCard key={user.id} user={user} />
                  ))}
                </ul>
                <ShowMore pages={users} />
              </>
            )
          }
        </Loaded>
      </PageBody>
    </>
  );
}

function UserCard({ user }: { user: Schemas['UserRow'] }) {
  return (
    <li>
      <Link
        to={`/admin/users/${user.id}`}
        className={cx(panel, 'flex items-center gap-3 p-3 transition active:scale-[0.99] over:bg-bar')}
      >
        <Avatar name={user.display_name} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-title-md">{user.display_name}</span>
            <StateBadge state={user.state} />
          </span>
          <span className="mt-0.5 block truncate text-body-sm text-muted">
            {user.last_active_at ? formatAgo(user.last_active_at) : 'Not active yet'}
            {user.role !== 'user' && ` • ${roleNames[user.role]}`}
          </span>
          <span className="mt-1.5 flex items-center gap-3 text-label-sm text-muted">
            <span className="inline-flex items-center gap-1">
              <MusicNote className="size-3.5 text-accent" />
              {count(user.songs_played, 'song')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" />
              {formatHours(user.listening_ms)}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}

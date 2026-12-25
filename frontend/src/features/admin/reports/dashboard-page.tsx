import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Chips } from '@/components/ui/choice';
import { TrendingDown, TrendingUp } from '@/components/ui/icons';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { formatAgo } from '@/lib/dates';
import { formatChange, formatHours, formatNumber } from '@/lib/format';
import { useCan } from '../access';
import { DashboardHeader, Loaded, Nothing, PageBody, Panel, panel } from '../admin-page';
import type { Schemas } from '../use-admin';
import { LineChart } from './charts';

type Dashboard = Schemas['Dashboard'];
type Period = 'today' | '7d' | '30d';

const periods = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
] as const;

const metrics: {
  key: keyof Dashboard &
    keyof Pick<Dashboard, 'total_users' | 'active_users' | 'songs_played' | 'listening_ms' | 'average_ms' | 'signups'>;
  label: string;
  format: (value: number) => string;
}[] = [
  { key: 'total_users', label: 'Total users', format: formatNumber },
  { key: 'active_users', label: 'Active users', format: formatNumber },
  { key: 'songs_played', label: 'Songs played', format: formatNumber },
  { key: 'listening_ms', label: 'Total listening time', format: formatHours },
  { key: 'average_ms', label: 'Avg time / user', format: formatHours },
  { key: 'signups', label: 'New signups', format: formatNumber },
];

export function DashboardPage() {
  const [period, setPeriod] = useState<Period>('7d');
  const seesPeople = useCan('editor');
  const dashboard = useQuery({
    queryKey: ['admin', 'dashboard', period],
    placeholderData: (previous) => previous,
    queryFn: () => unwrap(api.GET('/api/v1/admin/dashboard', { params: { query: { period } } })),
  });
  return (
    <>
      <DashboardHeader />
      <PageBody gap="lg">
        <h1 className="sr-only">Dashboard</h1>
        <Chips label="Date range" options={periods} value={period} onChange={setPeriod} size="md" />
        <Loaded query={dashboard} what="the dashboard" rowClass="h-25">
          {(data) => (
            <div className={cx('space-y-6 transition-opacity', dashboard.isPlaceholderData && 'opacity-60')}>
              <section aria-label="Key metrics" className="grid grid-cols-2 gap-2 tablet:grid-cols-3">
                {metrics.map(({ key, label, format }) => (
                  <MetricCard key={key} label={label} value={format(data[key].value)} change={data[key].change} />
                ))}
              </section>
              <div className="grid items-start gap-6 desk:grid-cols-2">
                <div className="desk:col-span-2">
                  <Panel
                    title="Plays per day"
                    note={data.plays_per_day.length > 7 ? 'Last 30 days' : 'Last 7 days'}
                    end={
                      data.plays_change !== null && (
                        <span className="text-label-md text-accent">{formatChange(data.plays_change)}</span>
                      )
                    }
                  >
                    <LineChart days={data.plays_per_day} />
                  </Panel>
                </div>
                <TopSongs songs={data.top_songs} />
                {seesPeople && <Activity />}
              </div>
            </div>
          )}
        </Loaded>
      </PageBody>
    </>
  );
}

function MetricCard({ label, value, change }: { label: string; value: string; change: number | null }) {
  const Trend = (change ?? 0) < 0 ? TrendingDown : TrendingUp;
  return (
    <div className={cx(panel, 'flex flex-col justify-between gap-2 p-3.5')}>
      <h2 className="text-body-sm text-muted">{label}</h2>
      <div>
        <p className="text-headline-md">{value}</p>
        {change === null ? (
          <p className="mt-1 text-label-sm text-muted">Nothing to compare</p>
        ) : (
          <p className={cx('mt-1 flex items-center gap-1 text-label-sm', change < 0 ? 'text-error' : 'text-accent')}>
            <Trend className="size-3.5" />
            {formatChange(change)}
            <span className="sr-only"> compared with the period before</span>
          </p>
        )}
      </div>
    </div>
  );
}

function TopSongs({ songs }: { songs: Dashboard['top_songs'] }) {
  return (
    <Panel title="Top 5 songs" end={<span className="text-label-sm text-muted">Plays</span>}>
      {songs.length === 0 ? (
        <Nothing>No song was played in this period.</Nothing>
      ) : (
        <ol className="divide-y divide-raised">
          {songs.map((song, index) => (
            <li key={song.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={cx('w-4 text-center text-label-md', index === 0 ? 'text-accent' : 'text-muted')}
                >
                  {index + 1}
                </span>
                <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="size-10" />
                <span className="min-w-0">
                  <span className="block truncate text-title-sm">{song.title}</span>
                  <span className="block truncate text-body-sm text-muted">{song.artist}</span>
                </span>
              </span>
              <span className="shrink-0 text-label-md">{formatNumber(song.plays)}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Activity() {
  const activity = useQuery({
    queryKey: ['admin', 'activity'],
    // Only while this page is visible, so that the database can sleep.
    refetchInterval: 60_000,
    queryFn: () => unwrap(api.GET('/api/v1/admin/activity')),
  });
  return (
    <section aria-labelledby="live-activity" className={cx(panel, 'p-4')}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-accent" />
          <h2 id="live-activity" className="text-title-md">
            Live activity
          </h2>
        </div>
        <span className="text-label-sm text-muted">Every minute</span>
      </div>
      <Loaded query={activity} what="the activity" rows={3} rowClass="h-5">
        {(items) =>
          items.length === 0 ? (
            <Nothing>Nothing has happened yet.</Nothing>
          ) : (
            <ul className="space-y-3">
              {items.slice(0, 8).map((item) => (
                <li key={`${item.kind}-${item.user_id}-${item.at}`} className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-body-md">
                    <Link to={`/admin/users/${item.user_id}`} className="font-semibold over:underline">
                      {item.user_name}
                    </Link>{' '}
                    {item.kind === 'played' ? (
                      <>
                        played <span className="text-accent">{item.song_title}</span>
                      </>
                    ) : (
                      'signed up'
                    )}
                  </p>
                  <span className="shrink-0 text-label-sm text-muted">{formatAgo(item.at, { long: true })}</span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

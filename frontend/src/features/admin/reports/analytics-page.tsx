import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { Chips } from '@/components/ui/choice';
import { Devices, Download, LoaderCircle, Repeat, SearchX, SkipForward, TrendingUp } from '@/components/ui/icons';
import { ProgressBar } from '@/components/ui/progress-bar';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { count, formatChange, formatNumber, formatPercent } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { headerButton, Loaded, Nothing, PageBody, Panel, panel, SubHeader } from '../admin-page';
import { type Schemas, useAction } from '../use-admin';
import { Heatmap, HeatmapKey } from './charts';

type Analytics = Schemas['Analytics'];
type Period = '7d' | '30d' | '90d' | 'all';

const periods = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: 'all', label: 'All Time' },
] as const;

const before: Record<Period, string> = {
  '7d': 'vs last wk',
  '30d': 'vs last 30 days',
  '90d': 'vs last 90 days',
  all: '',
};
const deviceNames = { ios: 'iOS', android: 'Android', web: 'Web' };
const hour = (value: number) => `${String(value % 24).padStart(2, '0')}:00`;

export function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>('7d');
  const analytics = useQuery({
    queryKey: ['admin', 'analytics', period],
    placeholderData: (previous) => previous,
    queryFn: () => unwrap(api.GET('/api/v1/admin/analytics', { params: { query: { period } } })),
  });
  const download = useAction(
    async () => {
      const file = await unwrap(
        api.GET('/api/v1/admin/analytics.csv', {
          params: { query: { period } },
          parseAs: 'blob',
        }),
      );
      saveFile(file, `lowtide-analytics-${period}.csv`);
    },
    { success: 'Analytics CSV exported', refresh: ['none'] },
  );
  return (
    <>
      <SubHeader title="Analytics">
        <button
          type="button"
          aria-busy={download.isPending}
          onClick={() => {
            if (!download.isPending) download.mutate();
          }}
          className={cx(headerButton('stage'), 'gap-1.5 px-3.5 text-label-md font-semibold')}
        >
          {download.isPending ? <LoaderCircle className="size-4.5 animate-spin" /> : <Download className="size-4.5" />}
          Export CSV
        </button>
      </SubHeader>
      <PageBody gap="sm">
        <div className="pb-1">
          <Chips label="Period" options={periods} value={period} onChange={setPeriod} tone="light" />
        </div>
        <Loaded query={analytics} what="the analytics" rowClass="h-40">
          {(data) => (
            <div
              className={cx(
                'grid items-start gap-4 transition-opacity desk:grid-cols-2',
                analytics.isPlaceholderData && 'opacity-60',
              )}
            >
              <div className="grid grid-cols-2 gap-3 desk:col-span-2">
                <Returning data={data} note={before[period]} />
                <DeviceSplit devices={data.devices} />
              </div>
              <Panel
                title="Plays by Hour"
                note={
                  data.peak_hour === null
                    ? 'No plays in this period'
                    : `Peak listening: ${hour(data.peak_hour)} – ${hour(data.peak_hour + 3)}`
                }
                end={<HeatmapKey />}
              >
                <Heatmap days={data.plays_by_hour} />
              </Panel>
              <Genres genres={data.top_genres} />
              <Artists artists={data.top_artists} />
              <Songs songs={data.top_songs} />
              <Skipped songs={data.most_skipped} />
              <Misses misses={data.search_misses} />
            </div>
          )}
        </Loaded>
      </PageBody>
    </>
  );
}

function Returning({ data, note }: { data: Analytics; note: string }) {
  const change = data.returning_change;
  return (
    <section aria-label="Returning Users" className={cx(panel, 'flex flex-col justify-between p-3.5')}>
      <div className="flex h-6 items-center justify-between">
        <h2 className="text-label-sm text-muted">Returning Users</h2>
        <Repeat className="size-4.5 text-accent" />
      </div>
      <div className="mt-3">
        <p className="text-headline-lg">{formatPercent(data.returning)}</p>
        <p className="mt-1 text-label-sm text-muted">
          {change === null ? (
            'On 2 or more days'
          ) : (
            <>
              <span className={change < 0 ? 'text-error' : 'text-accent'}>{formatChange(change)}</span> {note}
            </>
          )}
        </p>
      </div>
      <div className="mt-3">
        <ProgressBar value={data.returning} size="md" />
      </div>
    </section>
  );
}

const deviceColors = ['bg-accent', 'bg-muted', 'bg-highest'];

function DeviceSplit({ devices }: { devices: Analytics['devices'] }) {
  return (
    <section aria-label="Device Split" className={cx(panel, 'flex flex-col justify-between p-3.5')}>
      <div className="flex h-6 items-center justify-between">
        <h2 className="text-label-sm text-muted">Device Split</h2>
        <Devices className="size-4.5 text-muted" />
      </div>
      <div aria-hidden="true" className="my-3 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-raised">
        {devices.map(({ device, share }, index) => (
          <div key={device} className={deviceColors[index]} style={{ width: `${String(share)}%` }} />
        ))}
      </div>
      <ul className="space-y-1.5">
        {devices.map(({ device, share }, index) => (
          <li key={device} className="flex items-center justify-between text-label-sm">
            <span className={cx('flex items-center gap-1.5', index > 0 && 'text-muted')}>
              <span aria-hidden="true" className={cx('size-2 rounded-full', deviceColors[index])} />
              {deviceNames[device]}
            </span>
            <span className="font-semibold">{formatPercent(share)}</span>
          </li>
        ))}
        {devices.length === 0 && <li className="text-label-sm text-muted">No visits in this period</li>}
      </ul>
    </section>
  );
}

function Genres({ genres }: { genres: Analytics['top_genres'] }) {
  const tones = ['accent', 'soft', 'faint'] as const;
  return (
    <Panel title="Top Genres" end={<span className="text-label-sm text-muted">Share of plays</span>}>
      {genres.length === 0 && <Nothing>No plays in this period.</Nothing>}
      <ul className="space-y-3">
        {genres.map(({ name, share }, index) => (
          <li key={name}>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-body-md font-medium">{name}</span>
              <span className={cx('text-label-md font-semibold', index === 0 ? 'text-accent' : 'text-muted')}>
                {formatPercent(share)}
              </span>
            </div>
            <ProgressBar value={share} tone={tones[Math.min(index, 2)] ?? 'faint'} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Artists({ artists }: { artists: Analytics['top_artists'] }) {
  return (
    <Panel title="Top Artists" end={<span className="text-label-sm text-muted">Growth</span>}>
      {artists.length === 0 && <Nothing>No plays in this period.</Nothing>}
      <ol className="space-y-3">
        {artists.map((artist, index) => (
          <li key={artist.id} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className={cx('w-4 text-label-md', index === 0 ? 'text-accent' : 'text-muted')}>
                {index + 1}
              </span>
              <span className="overflow-hidden rounded-full">
                <Artwork artwork={toArtwork(artist.artwork)} sizes="40px" className="size-10" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-title-sm">{artist.name}</span>
                <span className="block truncate text-body-sm text-muted">
                  {[artist.genre, `${formatNumber(artist.plays)} ${artist.plays === 1 ? 'play' : 'plays'}`]
                    .filter(Boolean)
                    .join(' • ')}
                </span>
              </span>
            </span>
            <span
              className={cx(
                'shrink-0 text-label-sm',
                artist.change === null ? 'text-muted' : artist.change < 0 ? 'text-error' : 'text-accent',
              )}
            >
              {artist.change === null ? 'New' : formatChange(artist.change)}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Songs({ songs }: { songs: Analytics['top_songs'] }) {
  return (
    <Panel title="Top Songs" tall end={<TrendingUp className="size-5 text-accent" />}>
      {songs.length === 0 && <Nothing>No plays in this period.</Nothing>}
      <ol className="space-y-2.5">
        {songs.map((song) => (
          <li key={song.id} className="flex min-h-touch items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <Artwork artwork={toArtwork(song.artwork)} sizes="40px" className="size-10" />
              <span className="min-w-0">
                <span className="block truncate text-title-sm">{song.title}</span>
                <span className="block truncate text-body-sm text-muted">{song.artist}</span>
              </span>
            </span>
            <span className="shrink-0 text-label-md">
              {formatNumber(song.plays)}
              <span className="sr-only"> plays</span>
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Skipped({ songs }: { songs: Analytics['most_skipped'] }) {
  return (
    <Panel title="Most Skipped Songs" tall end={<SkipForward className="size-5 text-muted" />}>
      {songs.length === 0 && <Nothing>No song was skipped in this period.</Nothing>}
      <ul className="space-y-2.5">
        {songs.map((song) => (
          <li key={song.id} className="flex min-h-touch items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate text-title-sm">{song.title}</span>
              <span className="block truncate text-body-sm text-muted">
                {song.artist} • {formatPercent(song.rate)} skip rate
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-raised px-2.5 py-1 text-label-sm text-muted">
              {song.skips < 1000 ? count(song.skips, 'skip') : `${formatNumber(song.skips, 1000)} skips`}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Misses({ misses }: { misses: Analytics['search_misses'] }) {
  return (
    <Panel
      title="Searches with No Results"
      note="Catalog gaps to prioritize"
      end={<SearchX className="size-5 text-accent" />}
    >
      {misses.length === 0 && <Nothing>Every search in this period found something.</Nothing>}
      <ul className="flex flex-wrap gap-2">
        {misses.map((miss, index) => (
          <li key={miss.term} className="flex max-w-full items-center gap-2 rounded-full bg-raised px-3 py-1.5">
            <span className="truncate text-body-sm">‘{miss.term}’</span>
            <span className={cx('text-label-sm font-semibold', index < 2 ? 'text-accent' : 'text-muted')}>
              {formatNumber(miss.count)}
              <span className="sr-only"> times</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

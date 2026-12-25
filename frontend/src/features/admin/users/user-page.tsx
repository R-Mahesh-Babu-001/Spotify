import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Artwork } from '@/components/music/artwork';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Chips } from '@/components/ui/choice';
import {
  Block,
  Calendar,
  Clock,
  DeleteForever,
  Devices,
  Headphones,
  Hourglass,
  type IconType,
  LoaderCircle,
  LockReset,
  Mail,
  MusicNote,
  Queue,
  Timelapse,
} from '@/components/ui/icons';
import { showToast } from '@/components/ui/toast-store';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { useSession } from '@/lib/api/session';
import { cx } from '@/lib/cx';
import { formatAgo, formatDate, formatMoment } from '@/lib/dates';
import { count, formatHours, formatNumber, formatPlayed } from '@/lib/format';
import { roleNames, useCan } from '../access';
import { Loaded, Nothing, PageBody, panel, SubHeader } from '../admin-page';
import { Confirm } from '../confirm';
import { BarChart } from '../reports/charts';
import { ShowMore } from '../show-more';
import { type Schemas, useAction } from '../use-admin';
import { usePages } from '../use-pages';
import { MessageDialog } from './message-dialog';
import { StateBadge } from './state-badge';

type User = Schemas['UserDetails'];

export function UserPage() {
  const { id = '' } = useParams();
  const user = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/users/{user_id}', {
          params: { path: { user_id: id } },
        }),
      ),
  });
  return (
    <>
      <SubHeader title="User Details" back="/admin/users" keepBack>
        <Badge tone="accent" strong>
          Admin
        </Badge>
      </SubHeader>
      <PageBody>
        <Loaded query={user} what="this person" rowClass="h-28">
          {(data) => <Details key={data.id} user={data} />}
        </Loaded>
      </PageBody>
    </>
  );
}

function Details({ user }: { user: User }) {
  const average = user.ms_per_day.reduce((sum, { value }) => sum + value, 0) / Math.max(1, user.ms_per_day.length);
  return (
    <div className="grid items-start gap-5 desk:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <Card user={user} />
        <section aria-label="Totals" className="grid grid-cols-2 gap-3">
          <Stat label="Songs played" icon={MusicNote} value={formatNumber(user.songs_played)} />
          <Stat label="Time in app" icon={Hourglass} value={formatHours(user.app_ms)} />
          <Stat label="Listening time" icon={Headphones} value={formatHours(user.listening_ms)} />
          <Stat label="Average session" icon={Timelapse} value={formatHours(user.average_session_ms)} />
        </section>
        <section aria-label="Time spent per day" className={cx(panel, 'p-4')}>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-title-sm">Time spent per day</h2>
              <p className="text-label-sm text-outline">Last 7 days (minutes)</p>
            </div>
            <span className="text-label-sm font-semibold text-accent">Avg {formatHours(average)}/day</span>
          </div>
          <BarChart days={user.ms_per_day} caption="Time in the app per day" />
        </section>
      </div>
      <div className="min-w-0 space-y-5">
        <History user={user} />
        <Actions user={user} />
      </div>
    </div>
  );
}

function Card({ user }: { user: User }) {
  return (
    <section aria-label="Person" className={cx(panel, 'flex items-start gap-3.5 p-4')}>
      <span className="relative shrink-0">
        <Avatar name={user.display_name} size="xl" />
        {user.state !== 'blocked' && user.state !== 'inactive' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 size-3.5 rounded-full border-2 border-surface bg-accent"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-title-md">{user.display_name}</h2>
          <StateBadge state={user.state} dot />
        </div>
        <p className="mt-0.5 truncate text-body-sm text-muted">{user.email}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-label-sm text-outline">
          <span className="inline-flex items-center gap-1">
            <Calendar className="size-3.5" />
            Joined {formatDate(user.created_at)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" />
            {user.last_active_at ? formatAgo(user.last_active_at, { long: true }) : 'Not active yet'}
          </span>
          {user.role !== 'user' && <Badge tone="plain">{roleNames[user.role]}</Badge>}
        </div>
      </div>
    </section>
  );
}

function Stat({ label, icon: Icon, value }: { label: string; icon: IconType; value: string }) {
  return (
    <div className={cx(panel, 'p-3.5')}>
      <div className="mb-1.5 flex items-center justify-between text-muted">
        <h2 className="text-label-sm">{label}</h2>
        <Icon className="size-4.5 text-accent" />
      </div>
      <p className="text-headline-sm">{value}</p>
    </div>
  );
}

const tabs = [
  { value: 'plays', label: 'Play history' },
  { value: 'visits', label: 'Sessions' },
  { value: 'songs', label: 'Top songs' },
  { value: 'playlists', label: 'Playlists' },
] as const;

function History({ user }: { user: User }) {
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('plays');
  return (
    <section aria-label="History">
      <div className="pb-1">
        <Chips label="Show" options={tabs} value={tab} onChange={setTab} quiet />
      </div>
      <div className="mt-3">
        {tab === 'plays' && <Plays userId={user.id} />}
        {tab === 'visits' && <Visits user={user} />}
        {tab === 'songs' && (
          <Rows empty="No song was played yet.">
            {user.top_songs.map((song) => (
              <Row
                key={song.id}
                image={<Artwork artwork={toArtwork(song.artwork)} sizes="48px" className="size-12" />}
                title={song.title}
                detail={song.artist}
                end={count(song.plays, 'play')}
              />
            ))}
          </Rows>
        )}
        {tab === 'playlists' && (
          <Rows empty="No playlists yet.">
            {user.playlists.map((playlist) => (
              <Row
                key={playlist.id}
                image={<IconTile icon={Queue} />}
                title={playlist.title}
                detail={playlist.is_public ? 'Public' : 'Private'}
                end={count(playlist.song_count, 'song')}
              />
            ))}
          </Rows>
        )}
      </div>
    </section>
  );
}

function Rows({ children, empty }: { children: ReactNode[]; empty: string }) {
  if (children.length === 0) {
    return (
      <div className={cx(panel, 'p-4')}>
        <Nothing>{empty}</Nothing>
      </div>
    );
  }
  return <ul className={cx(panel, 'divide-y divide-raised')}>{children}</ul>;
}

function IconTile({ icon: Icon }: { icon: IconType }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-art bg-bar text-muted">
      <Icon />
    </span>
  );
}

type RowProps = {
  image: ReactNode;
  title: string;
  detail: string;
  end: string;
  note?: { text: string; strong: boolean };
};

function Row({ image, title, detail, end, note }: RowProps) {
  return (
    <li className="flex min-h-14 items-center gap-3 p-3">
      {image}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-title-sm">{title}</span>
        <span className="block truncate text-body-sm text-outline">{detail}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-label-md">{end}</span>
        {note && (
          <span className={cx('text-label-sm', note.strong ? 'font-semibold text-accent' : 'text-outline')}>
            {note.text}
          </span>
        )}
      </span>
    </li>
  );
}

function Plays({ userId }: { userId: string }) {
  const plays = usePages(['admin', 'user', userId, 'plays'], (cursor) =>
    unwrap(
      api.GET('/api/v1/admin/users/{user_id}/plays', {
        params: {
          path: { user_id: userId },
          query: { limit: 20, ...(cursor && { cursor }) },
        },
      }),
    ),
  );
  return (
    <Loaded query={plays} what="the play history">
      {({ items }) => (
        <>
          <Rows empty="No song was played yet.">
            {items.map((play) => (
              <Row
                key={play.id}
                image={<Artwork artwork={toArtwork(play.artwork)} sizes="48px" className="size-12" />}
                title={play.title}
                detail={formatMoment(play.started_at)}
                end={formatPlayed(play.played_ms)}
                note={{
                  text: play.completed ? 'Completed' : play.skipped ? 'Skipped' : 'Stopped',
                  strong: play.completed,
                }}
              />
            ))}
          </Rows>
          <ShowMore pages={plays} />
        </>
      )}
    </Loaded>
  );
}

const deviceNames = { ios: 'iOS', android: 'Android', web: 'Web browser' };

function Visits({ user }: { user: User }) {
  const visits = useQuery({
    queryKey: ['admin', 'user', user.id, 'visits'],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/users/{user_id}/visits', {
          params: { path: { user_id: user.id } },
        }),
      ),
  });
  return (
    <div className="space-y-4">
      <Loaded query={visits} what="the sessions">
        {(items) => (
          <Rows empty="No sessions yet.">
            {items.map((visit) => (
              <Row
                key={visit.id}
                image={<IconTile icon={Devices} />}
                title={deviceNames[visit.device]}
                detail={formatMoment(visit.started_at)}
                end={formatHours(visit.active_ms)}
                note={{
                  text: count(visit.songs_played, 'song'),
                  strong: false,
                }}
              />
            ))}
          </Rows>
        )}
      </Loaded>
      <h3 className="text-title-sm">Logged in on</h3>
      <Rows empty="Not logged in anywhere.">
        {user.devices.map((device) => (
          <Row
            key={`${device.name}-${device.since}`}
            image={<IconTile icon={Devices} />}
            title={device.name}
            detail={`Since ${formatMoment(device.since)}`}
            end={formatAgo(device.last_used_at)}
          />
        ))}
      </Rows>
    </div>
  );
}

const actionButton =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-full border px-4 text-label-lg transition active:scale-[0.98] disabled:opacity-45';
const calm = 'border-raised bg-surface over:bg-raised';
const danger = 'border-error/40 bg-error-fill/20 text-error over:bg-error-fill/40';

function Actions({ user }: { user: User }) {
  const navigate = useNavigate();
  const isMe = useSession((state) => state.user?.id === user.id);
  const isOwner = useCan('owner');
  const [open, setOpen] = useState<'message' | 'delete' | null>(null);
  const path = { user_id: user.id };
  const blocked = user.status === 'blocked';

  const reset = useAction(
    () =>
      unwrap(
        api.POST('/api/v1/admin/users/{user_id}/password-reset', {
          params: { path },
        }),
      ),
    {
      success: `A link to choose a new password is on its way to ${user.display_name}`,
    },
  );
  const setStatus = useAction(
    (status: Schemas['UserStatus']) =>
      unwrap(
        api.PATCH('/api/v1/admin/users/{user_id}/status', {
          params: { path },
          body: { status },
        }),
      ),
    {
      onSuccess: (_, status) => {
        showToast(
          status === 'blocked'
            ? {
                message: `${user.display_name} is blocked and logged out everywhere`,
                action: {
                  label: 'Undo',
                  onClick: () => {
                    setStatus.mutate('active');
                  },
                },
              }
            : { message: `${user.display_name} can log in again` },
        );
      },
    },
  );
  const remove = useAction(() => unwrap(api.DELETE('/api/v1/admin/users/{user_id}', { params: { path } })), {
    success: `The account of ${user.display_name} was deleted`,
    refresh: ['admin', 'users'],
    onSuccess: () => void navigate('/admin/users', { replace: true }),
  });

  return (
    <section aria-label="Actions" className="space-y-2.5 pt-2">
      <button
        type="button"
        className={cx(actionButton, calm)}
        onClick={() => {
          setOpen('message');
        }}
      >
        <Mail className="size-5" />
        Send message
      </button>
      <button
        type="button"
        className={cx(actionButton, calm)}
        aria-busy={reset.isPending}
        onClick={() => {
          if (!reset.isPending) reset.mutate();
        }}
      >
        {reset.isPending ? <LoaderCircle className="size-5 animate-spin" /> : <LockReset className="size-5" />}
        Reset password
      </button>
      {isOwner && !isMe && (
        <>
          <button
            type="button"
            className={cx(actionButton, blocked ? calm : danger)}
            aria-busy={setStatus.isPending}
            onClick={() => {
              if (!setStatus.isPending) setStatus.mutate(blocked ? 'active' : 'blocked');
            }}
          >
            {setStatus.isPending ? <LoaderCircle className="size-5 animate-spin" /> : <Block className="size-5" />}
            {blocked ? 'Unblock user' : 'Block user'}
          </button>
          <button
            type="button"
            className={cx(actionButton, danger)}
            onClick={() => {
              setOpen('delete');
            }}
          >
            <DeleteForever className="size-5" />
            Delete account
          </button>
        </>
      )}
      {open === 'message' && (
        <MessageDialog
          user={user}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
      {open === 'delete' && (
        <Confirm
          title={`Delete the account of ${user.display_name}?`}
          description="Their playlists, likes and listening history are deleted too. This can’t be undone."
          confirmLabel="Delete account"
          pending={remove.isPending}
          onConfirm={() => {
            remove.mutate();
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

import { useCallback, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { Dialog } from '@/components/ui/dialog';
import { House, Library, Search, UserRound } from '@/components/ui/icons';
import { ToastRegion } from '@/components/ui/toast';
import { AddToPlaylist } from '@/features/library/add-to-playlist';
import { MiniPlayer } from '@/features/player/mini-player';
import { PlayerBar } from '@/features/player/player-bar';
import { selectTrack, usePlayerStore } from '@/features/player/player-store';
import { shortcuts, useShortcuts } from '@/features/player/use-shortcuts';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cx } from '@/lib/cx';
import { useAppConfig } from './app-config';
import { BrandMark } from './brand';
import { OfflineBar } from './offline-bar';
import { TellTeam } from './tell-team';

const destinations = [
  { to: '/', label: 'Home', icon: House },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/profile', label: 'Profile', icon: UserRound },
];

/** Phones and tablets: bottom navigation and a mini player. From 1024px: a sidebar and a player bar. */
export function AppShell() {
  const isDesk = useMediaQuery('(min-width: 64rem)');
  // The full player takes the whole screen on phones, without navigation.
  const immersive = useLocation().pathname === '/now-playing' && !isDesk;
  // Without a song there is no player, so nothing needs room for it.
  const hasPlayer = usePlayerStore((state) => !!selectTrack(state));
  const [helpOpen, setHelpOpen] = useState(false);
  const navigate = useNavigate();

  const openSearch = useCallback(() => {
    void navigate('/search');
  }, [navigate]);
  const openHelp = useCallback(() => {
    setHelpOpen(true);
  }, []);
  useShortcuts({ onSearch: openSearch, onHelp: openHelp });

  return (
    <div
      className={cx(
        'desk:pl-60',
        hasPlayer ? 'desk:[--player-inset:6.5rem]' : 'desk:[--player-inset:1rem]',
        immersive ? 'bg-stage [--player-inset:1rem]' : hasPlayer ? '[--player-inset:8.75rem]' : '[--player-inset:4rem]',
      )}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-panel focus:bg-raised focus:p-3"
      >
        Skip to content
      </a>
      {isDesk && <Sidebar />}
      <main
        id="main"
        tabIndex={-1}
        className={cx(
          'min-h-dvh outline-none',
          !immersive &&
            (hasPlayer
              ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] desk:pb-34'
              : 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] desk:pb-8'),
        )}
      >
        <OfflineBar />
        <Outlet />
      </main>
      {isDesk ? (
        <PlayerBar />
      ) : (
        !immersive && (
          <>
            <MiniPlayer />
            <BottomNav />
          </>
        )
      )}
      <AddToPlaylist />
      <TellTeam />
      <ToastRegion />
      <ScrollRestoration />
      <Dialog open={helpOpen} onOpenChange={setHelpOpen} title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3">
          {shortcuts.map(([key, action]) => (
            <div key={key} className="contents">
              <dt>
                <kbd className="rounded-art bg-raised px-2 py-1 font-sans text-title-sm">{key}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </div>
  );
}

function Sidebar() {
  const { name } = useAppConfig();
  return (
    <div className="fixed inset-y-0 left-0 z-20 flex w-60 flex-col gap-4 bg-header px-3 pt-4 pb-28">
      <Link to="/" aria-label={`${name}, home`} className="flex min-h-touch items-center gap-3 rounded-panel px-3">
        <BrandMark />
        <span className="truncate text-headline-sm font-bold tracking-tight">{name}</span>
      </Link>
      <nav aria-label="Main navigation" className="flex flex-col gap-1">
        {destinations.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cx(
                'flex min-h-touch items-center gap-3 rounded-panel px-3 text-title-sm transition-colors',
                isActive ? 'bg-surface text-accent' : 'text-muted over:bg-surface over:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon filled={isActive} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function BottomNav() {
  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around bg-bar px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      {destinations.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            cx(
              'flex min-h-touch min-w-touch flex-col items-center justify-center transition-transform active:scale-95',
              isActive ? 'text-accent' : 'text-muted over:text-ink',
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icon filled={isActive} />
              <span className="text-label-sm">{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

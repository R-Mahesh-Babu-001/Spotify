import { Compass, House, Library, UserRound } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useNavigate, useSearchParams } from 'react-router';
import { Dialog } from '@/components/ui/dialog';
import { SearchField } from '@/components/ui/search-field';
import { ToastRegion } from '@/components/ui/toast';
import { Desk } from '@/features/player/desk';
import { MiniPlayer } from '@/features/player/mini-player';
import { shortcuts, useShortcuts } from '@/features/player/use-shortcuts';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cx } from '@/lib/cx';

const destinations = [
  { to: '/', label: 'Home', icon: House },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/profile', label: 'Profile', icon: UserRound },
];

export function AppShell() {
  const isDesk = useMediaQuery('(min-width: 75rem)');
  const isPhone = useMediaQuery('(max-width: 47.99rem)');
  const [helpOpen, setHelpOpen] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const openSearch = useCallback(() => {
    const field = search.current?.querySelector('input');
    if (field) field.focus();
    else void navigate('/explore');
  }, [navigate]);
  const openHelp = useCallback(() => {
    setHelpOpen(true);
  }, []);
  useShortcuts({ onSearch: openSearch, onHelp: openHelp });

  return (
    <div className="flex [--player-inset:8.5rem] tablet:[--player-inset:5rem] desk:[--player-inset:0px]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-panel focus:bg-raised focus:p-3"
      >
        Skip to content
      </a>
      <div className="min-w-0 flex-1">
        {!isPhone && <TopBar searchRef={search} />}
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto max-w-7xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(var(--player-inset)+env(safe-area-inset-bottom)+2rem)] outline-none tablet:px-6 tablet:pt-4"
        >
          <Outlet />
        </main>
      </div>
      {isDesk ? (
        <Desk />
      ) : (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-surface pb-[env(safe-area-inset-bottom)]">
          <MiniPlayer />
          {isPhone && <BottomNav />}
        </div>
      )}
      <ToastRegion />
      <ScrollRestoration />
      <Dialog open={helpOpen} onOpenChange={setHelpOpen} title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3">
          {shortcuts.map(([key, action]) => (
            <div key={key} className="contents">
              <dt>
                <kbd className="rounded-art bg-raised px-2 py-1 font-sans text-sm font-semibold">{key}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </div>
  );
}

function TopBar({ searchRef }: { searchRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <header className="sticky top-0 z-20 bg-canvas">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-6">
        <Link to="/" aria-label="Lowtide, home" className="mr-3 flex min-h-touch shrink-0 items-center gap-2.5">
          <img src="/icon.svg" alt="" className="size-8" />
          <span className="font-display text-lg font-bold">Lowtide</span>
        </Link>
        <nav aria-label="Main" className="flex">
          {destinations.slice(0, 3).map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cx(
                  'flex min-h-touch items-center rounded-panel px-3 text-sm font-semibold transition-colors dense:min-h-9',
                  isActive ? 'bg-raised text-ink' : 'text-muted over:text-ink',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div ref={searchRef} className="mx-auto w-full max-w-md pl-2">
          <UrlSearchField shortcut="/" />
        </div>
        <NavLink
          to="/profile"
          aria-label="Profile"
          className="grid size-touch shrink-0 place-items-center rounded-panel bg-raised over:ring-1 over:ring-control dense:size-9"
        >
          <UserRound aria-hidden="true" className="size-5" />
        </NavLink>
      </div>
    </header>
  );
}

const TYPING_PAUSE_MS = 250;

/** Keeps the search text in the address, so results can be shared and Back works. */
export function UrlSearchField({ shortcut }: { shortcut?: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const applied = params.get('q') ?? '';
  const [text, setText] = useState(applied);
  const [lastApplied, setLastApplied] = useState(applied);
  // The address changed somewhere else, for example with Back.
  if (applied !== lastApplied) {
    setLastApplied(applied);
    if (applied !== text.trim()) setText(applied);
  }

  useEffect(() => {
    if (text.trim() === applied) return;
    const timer = setTimeout(() => {
      const query = text.trim();
      void navigate(query ? `/explore?q=${encodeURIComponent(query)}` : '/explore', {
        replace: applied !== '',
      });
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, applied, navigate]);

  return (
    <SearchField
      label="Search music"
      placeholder="Songs, albums, artists"
      value={text}
      onValueChange={setText}
      {...(shortcut ? { shortcut } : {})}
    />
  );
}

function BottomNav() {
  return (
    <nav aria-label="Main" className="grid h-16 grid-cols-4">
      {destinations.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            cx(
              'flex flex-col items-center justify-center gap-1 text-xs font-semibold -outline-offset-2',
              isActive ? 'text-ink' : 'text-muted',
            )
          }
        >
          {({ isActive }) => (
            <>
              <span className={cx('grid h-7 w-12 place-items-center rounded-full', isActive && 'bg-raised')}>
                <Icon aria-hidden="true" className="size-5" />
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Add, ArrowLeft, More } from '@/components/ui/icons';
import { ToastRegion } from '@/components/ui/toast';
import { useAppConfig } from '@/features/shell/app-config';
import { BrandMark } from '@/features/shell/brand';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cx } from '@/lib/cx';
import { useSession } from '@/lib/api/session';
import { allows, useCan } from './access';
import { type Destination, groups, main } from './destinations';
import { useNewRequests } from './use-admin';

/** Phones and tablets: the bottom bar of the design. From 1024px: a sidebar with every page. */
export function AdminShell() {
  const isDesk = useMediaQuery('(min-width: 64rem)');
  // These have their own buttons at the bottom.
  const hasFooter = /^\/admin\/(upload|songs\/.+)$/.test(useLocation().pathname);
  return (
    <div className="min-h-dvh bg-stage [--player-inset:4rem] desk:pl-60 desk:[--player-inset:1rem]">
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
        className={cx('min-h-dvh pb-[calc(7rem+env(safe-area-inset-bottom))] outline-none', !hasFooter && 'desk:pb-12')}
      >
        <Outlet />
      </main>
      {!isDesk && !hasFooter && <BottomBar />}
      <ToastRegion />
      <ScrollRestoration />
    </div>
  );
}

const tab = 'flex min-h-touch min-w-touch flex-col items-center justify-center transition-transform active:scale-95';

function BottomBar() {
  const role = useSession((state) => state.user?.role);
  const { pathname } = useLocation();
  // More also stands for the pages it leads to.
  const inMore = groups.some(({ items }) => items.some(({ to }) => pathname.startsWith(to)));
  const items = main.filter((item) => allows(role, item.role));
  const render = ({ to, label, icon: Icon, end }: Destination) => (
    <NavLink
      key={to}
      to={to}
      end={end ?? false}
      className={({ isActive }) =>
        cx(tab, isActive || (inMore && label === 'More') ? 'text-accent' : 'text-muted over:text-ink')
      }
    >
      {({ isActive }) => (
        <>
          <Icon filled={isActive} />
          <span className="mt-0.5 text-label-sm">{label}</span>
        </>
      )}
    </NavLink>
  );
  return (
    <nav
      aria-label="Admin navigation"
      className="fixed inset-x-0 bottom-0 z-40 bg-bar pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex h-16 max-w-xl items-center justify-around px-2">
        {items.slice(0, 2).map(render)}
        {allows(role, 'editor') && (
          <Link
            to="/admin/upload"
            className="-mt-5 flex flex-col items-center justify-center transition-transform active:scale-95"
          >
            <span className="grid size-12 place-items-center rounded-full bg-accent text-on-accent">
              <Add className="size-6.5" />
            </span>
            <span className="mt-0.5 text-label-sm text-muted">Upload</span>
          </Link>
        )}
        {items.slice(2).map(render)}
        {render({
          to: '/admin/more',
          label: 'More',
          icon: More,
          role: 'viewer',
        })}
      </div>
    </nav>
  );
}

function Sidebar() {
  const role = useSession((state) => state.user?.role);
  const canUpload = useCan('editor');
  const requests = useNewRequests();
  const { name } = useAppConfig();
  const render = ({ to, label, icon: Icon, end }: Destination) => (
    <NavLink
      key={to}
      to={to}
      end={end ?? false}
      className={({ isActive }) =>
        cx(
          'flex min-h-touch items-center gap-3 rounded-panel px-3 text-title-sm transition-colors',
          isActive ? 'bg-surface text-accent' : 'text-muted over:bg-surface over:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon filled={isActive} className="size-5" />
          <span className="flex-1">{label}</span>
          {to === '/admin/requests' && <NewRequests count={requests.data?.new ?? 0} />}
        </>
      )}
    </NavLink>
  );
  return (
    <div className="fixed inset-y-0 left-0 z-30 flex w-60 flex-col gap-4 overflow-y-auto bg-header px-3 py-4">
      <Link to="/" className="flex min-h-touch items-center gap-3 rounded-panel px-3 over:bg-surface">
        <ArrowLeft className="size-5 text-muted" />
        <BrandMark />
        <span className="truncate text-title-lg font-bold tracking-tight">Admin</span>
        <span className="sr-only">, back to {name}</span>
      </Link>
      {canUpload && (
        <Link
          to="/admin/upload"
          className="flex min-h-touch items-center justify-center gap-2 rounded-full bg-accent text-label-lg text-on-accent transition active:scale-95 over:opacity-90"
        >
          <Add className="size-5" />
          Upload
        </Link>
      )}
      <nav aria-label="Admin navigation" className="flex flex-col gap-4">
        <div className="flex flex-col">{main.filter((item) => allows(role, item.role)).map(render)}</div>
        {groups.map(({ title, items }) => {
          const shown = items.filter((item) => allows(role, item.role));
          return (
            shown.length > 0 && (
              <div key={title} role="group" aria-label={title} className="flex flex-col">
                <span aria-hidden="true" className="px-3 pb-1 text-label-sm text-muted">
                  {title}
                </span>
                {shown.map(render)}
              </div>
            )
          );
        })}
      </nav>
    </div>
  );
}

export function NewRequests({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="rounded-full bg-accent px-2 py-0.5 text-label-sm font-semibold text-on-accent">
      {count}
      <span className="sr-only"> new</span>
    </span>
  );
}

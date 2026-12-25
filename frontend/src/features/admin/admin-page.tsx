import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { ArrowLeft, Search } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { NotificationsLink } from '@/features/shell/app-header';
import { cx } from '@/lib/cx';
import { problemText } from './use-admin';

const iconLink =
  'grid size-touch place-items-center rounded-full text-muted transition active:scale-95 over:bg-raised over:text-ink';

/** The bar at the top. The four main pages lead back to the app, the others to the page before. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 bg-bar pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 desk:px-8">{children}</div>
    </header>
  );
}

type MainHeaderProps = {
  /** The small label next to "Admin". */
  tag?: ReactNode;
  onSearch?: () => void;
};

export function MainHeader({ tag, onSearch }: MainHeaderProps) {
  return (
    <Bar>
      <Link to="/" className="-ml-2 flex h-11 items-center gap-2 rounded-full pr-2 over:bg-raised">
        <span className="grid size-touch place-items-center text-muted">
          <ArrowLeft />
        </span>
        <span className="text-title-lg font-bold tracking-tight">Admin</span>
        {tag}
        <span className="sr-only">Back to app</span>
      </Link>
      <div className="-mr-2 flex items-center gap-1">
        {onSearch ? (
          <button type="button" aria-label="Search" onClick={onSearch} className={iconLink}>
            <Search />
          </button>
        ) : (
          <Link to="/admin/songs" state={{ search: true }} aria-label="Search songs" className={iconLink}>
            <Search />
          </Link>
        )}
        <NotificationsLink />
      </div>
    </Bar>
  );
}

/** Drawn a little differently from the other pages, as in Stitch. */
export function DashboardHeader() {
  return (
    <Bar>
      <div className="flex items-center gap-2">
        <Link
          to="/"
          className="flex h-11 min-w-touch items-center gap-1 rounded-art text-muted transition-colors over:text-ink"
        >
          <ArrowLeft className="size-5.5" />
          <span className="text-label-md">Back to app</span>
        </Link>
        <span className="rounded-full bg-raised px-2.5 py-0.5 text-title-sm font-bold tracking-tight">Admin</span>
      </div>
      <div className="flex items-center gap-1">
        <Link to="/admin/songs" state={{ search: true }} aria-label="Search songs" className={iconLink}>
          <Search />
        </Link>
        <NotificationsLink />
      </div>
    </Bar>
  );
}

type SubHeaderProps = {
  title: string;
  back?: string;
  tag?: boolean;
  /** The sidebar on desktop already leads to pages from More. */
  keepBack?: boolean;
  children?: ReactNode;
};

export function SubHeader({ title, back = '/admin/more', tag = false, keepBack = false, children }: SubHeaderProps) {
  return (
    <Bar>
      <div className="flex min-w-0 items-center gap-2">
        <Link
          to={back}
          aria-label="Back"
          className={cx(
            '-ml-2 grid size-touch shrink-0 place-items-center rounded-full transition active:scale-95 over:bg-raised',
            !keepBack && 'desk:hidden',
          )}
        >
          <ArrowLeft />
        </Link>
        <h1 className="truncate text-title-lg font-bold tracking-tight">{title}</h1>
        {tag && (
          <Badge tone="accent" strong>
            Admin
          </Badge>
        )}
      </div>
      {children}
    </Bar>
  );
}

/** The small orange button in the header of a page. */
export function headerButton(ink: 'accent' | 'stage' = 'accent') {
  return cx(
    'relative flex h-9 shrink-0 items-center gap-1 rounded-full bg-accent px-4 text-label-lg transition before:absolute before:inset-x-0 before:-inset-y-1 active:scale-95 disabled:opacity-45 over:opacity-90',
    ink === 'accent' ? 'text-on-accent' : 'text-stage',
  );
}

export function PageBody({ children, gap = 'md' }: { children: ReactNode; gap?: 'sm' | 'md' | 'lg' }) {
  return (
    <div
      className={cx(
        'mx-auto max-w-6xl px-4 pt-4 desk:px-8 desk:pt-6',
        { sm: 'space-y-4', md: 'space-y-5', lg: 'space-y-6' }[gap],
      )}
    >
      {children}
    </div>
  );
}

export const panel = 'rounded-panel border border-raised bg-surface';

/** `tall`: the title stands in a higher line, as beside the icons of Analytics. */
export function Panel({
  title,
  tall = false,
  note,
  end,
  children,
  label,
}: {
  title?: string;
  tall?: boolean;
  note?: string;
  end?: ReactNode;
  label?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label ?? title} className={cx(panel, 'min-w-0 p-4')}>
      {title && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className={cx(tall && 'min-h-6.5')}>
            <h2 className="text-title-md">{title}</h2>
            {note && <p className="text-body-sm text-muted">{note}</p>}
          </div>
          {end}
        </div>
      )}
      {children}
    </section>
  );
}

type LoadedProps<T> = {
  query: UseQueryResult<T>;
  /** For example "the songs". */
  what: string;
  children: (data: T) => ReactNode;
  rows?: number;
  rowClass?: string;
};

/** Loading, error and content of one part of a page. */
export function Loaded<T>({ query, what, children, rows = 4, rowClass = 'h-19' }: LoadedProps<T>) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) {
    return (
      <ErrorState
        title={`Couldn’t load ${what}`}
        message={problemText(query.error)}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <div role="status" aria-label={`Loading ${what}`} className="space-y-2.5">
      {Array.from({ length: rows }, (_, row) => (
        <Skeleton key={row} className={cx('w-full', rowClass)} />
      ))}
    </div>
  );
}

export function Nothing({ children }: { children: ReactNode }) {
  return <p className="text-body-md text-muted">{children}</p>;
}

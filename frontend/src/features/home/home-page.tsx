import { Link } from 'react-router';
import { CoverCard } from '@/components/music/cover-card';
import { ShortcutTile } from '@/components/music/shortcut-tile';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Bell, Disc3, Equalizer, Settings } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { greeting } from './greeting';
import { type HomeSection, useHome } from './use-home';

const PLACEHOLDERS = [1, 2, 3, 4, 5, 6];

export function HomePage() {
  const home = useHome();
  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between bg-header px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 desk:hidden">
        <Link to="/" aria-label="Lowtide, home" className="flex items-center gap-2">
          <span className="grid size-touch place-items-center text-accent">
            <Equalizer />
          </span>
          <span className="text-headline-sm font-bold tracking-tight">Lowtide</span>
        </Link>
        <NotificationsLink />
      </header>
      <div className="mx-auto max-w-7xl space-y-6 px-4 pt-2 desk:space-y-8 desk:px-8 desk:pt-6">
        <div className="flex items-center justify-between pt-2">
          <h1 className="text-headline-lg">{greeting(new Date().getHours())}</h1>
          <div className="flex items-center gap-2">
            <span className="hidden desk:block">
              <NotificationsLink />
            </span>
            <Link
              to="/profile"
              aria-label="Settings"
              className="grid size-touch place-items-center rounded-full bg-surface transition active:scale-95 over:bg-raised"
            >
              <Settings />
            </Link>
          </div>
        </div>
        {home.isPending ? (
          <HomeSkeleton />
        ) : home.isError ? (
          <ErrorState
            title="Couldn’t load Home"
            message="Check your connection. If music is playing, it keeps playing."
            retrying={home.isFetching}
            onRetry={() => void home.refetch()}
          />
        ) : home.data.length === 0 ? (
          <EmptyState icon={Disc3} title="No music yet" message="Songs appear here as soon as they are published." />
        ) : (
          home.data.map((section) =>
            section.kind === 'recently_played' ? (
              <Shortcuts key={section.id} section={section} />
            ) : (
              <CardRow key={section.id} section={section} />
            ),
          )
        )}
      </div>
    </>
  );
}

function NotificationsLink() {
  return (
    <Link
      to="/notifications"
      aria-label="Notifications"
      className="grid size-touch place-items-center rounded-full text-muted transition active:scale-95 over:bg-raised over:text-ink"
    >
      <Bell />
    </Link>
  );
}

function Shortcuts({ section }: { section: HomeSection }) {
  return (
    <section aria-label={section.title} className="grid grid-cols-2 gap-2 tablet:grid-cols-3 desk:gap-3">
      {section.cards.map((card) => (
        <ShortcutTile key={card.id} title={card.title} artwork={card.artwork} onPlay={card.play} />
      ))}
    </section>
  );
}

function CardRow({ section }: { section: HomeSection }) {
  const headingId = `section-${section.id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id={headingId} className="text-headline-sm">
          {section.title}
        </h2>
        <Link
          to={`/section/${section.id}`}
          aria-label={`See all: ${section.title}`}
          className="flex min-h-touch items-center text-label-md text-muted over:text-ink"
        >
          See all
        </Link>
      </div>
      <div className="-mr-4 no-scrollbar flex gap-3 overflow-x-auto pr-4 desk:-mr-8 desk:pr-8">
        {section.cards.map((card) => (
          <CoverCard
            key={card.id}
            title={card.title}
            subtitle={card.subtitle}
            artwork={card.artwork}
            onPlay={card.play}
          />
        ))}
      </div>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading Home" className="space-y-6">
      <div className="grid grid-cols-2 gap-2 tablet:grid-cols-3">
        {PLACEHOLDERS.map((item) => (
          <Skeleton key={item} className="h-14" />
        ))}
      </div>
      {PLACEHOLDERS.slice(0, 2).map((row) => (
        <div key={row} className="space-y-3">
          <Skeleton className="h-11 w-40" />
          <div className="flex gap-3 overflow-hidden">
            {PLACEHOLDERS.map((item) => (
              <Skeleton key={item} className="h-49 w-36 shrink-0" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

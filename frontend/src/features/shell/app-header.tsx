import { Link } from 'react-router';
import { Bell, Equalizer } from '@/components/ui/icons';
import { cx } from '@/lib/cx';

/** The bar with the name on phones and tablets. Library has it without a background, as in Stitch. */
export function AppHeader({ plain = false }: { plain?: boolean }) {
  return (
    <header
      className={cx(
        'sticky top-0 z-20 flex items-center justify-between px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 desk:hidden',
        plain ? 'bg-canvas' : 'bg-header',
      )}
    >
      <Link to="/" aria-label="Lowtide, home" className="flex items-center gap-2">
        <span className="grid size-touch place-items-center text-accent">
          <Equalizer />
        </span>
        <span className={cx('text-headline-sm font-bold tracking-tight', plain && 'text-bright')}>Lowtide</span>
      </Link>
      <NotificationsLink />
    </header>
  );
}

export function NotificationsLink() {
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

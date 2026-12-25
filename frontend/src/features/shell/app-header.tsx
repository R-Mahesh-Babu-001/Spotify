import { Link } from 'react-router';
import { Bell } from '@/components/ui/icons';
import { cx } from '@/lib/cx';
import { useAppConfig } from './app-config';
import { BrandMark } from './brand';
import { useUnread } from './notifications';

/** The bar with the name on phones and tablets. Library has it without a background, as in Stitch. */
export function AppHeader({ plain = false }: { plain?: boolean }) {
  const { name } = useAppConfig();
  return (
    <header
      className={cx(
        'sticky top-0 z-20 flex items-center justify-between px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 desk:hidden',
        plain ? 'bg-canvas' : 'bg-header',
      )}
    >
      <Link to="/" aria-label={`${name}, home`} className="flex items-center gap-2">
        <span className="grid size-touch place-items-center text-accent">
          <BrandMark />
        </span>
        <span className={cx('text-headline-sm font-bold tracking-tight', plain && 'text-bright')}>{name}</span>
      </Link>
      <NotificationsLink />
    </header>
  );
}

export function NotificationsLink() {
  const unread = useUnread();
  return (
    <Link
      to="/notifications"
      aria-label={unread > 0 ? `Notifications, ${String(unread)} new` : 'Notifications'}
      className="relative grid size-touch place-items-center rounded-full text-muted transition active:scale-95 over:bg-raised over:text-ink"
    >
      <Bell />
      {unread > 0 && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-2 rounded-full bg-accent" />}
    </Link>
  );
}

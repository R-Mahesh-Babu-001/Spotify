import { EmptyState } from '@/components/ui/empty-state';
import { Bell, Library, Search } from '@/components/ui/icons';
import { Page } from './page';

export function NotificationsPage() {
  return (
    <Page title="Notifications" back="/">
      <EmptyState icon={Bell} title="No notifications" message="Messages from the Lowtide team will appear here." />
    </Page>
  );
}

/* Replaced by the real screens in the next step. */
export function SearchPage() {
  return (
    <Page title="Search">
      <EmptyState icon={Search} title="Search is being built" message="Until then, all music is on Home." />
    </Page>
  );
}

export function LibraryPage() {
  return (
    <Page title="Your Library">
      <EmptyState icon={Library} title="Your Library is being built" message="Until then, all music is on Home." />
    </Page>
  );
}

import { EmptyState } from '@/components/ui/empty-state';
import { Bell } from '@/components/ui/icons';
import { Page } from './page';

export function NotificationsPage() {
  return (
    <Page title="Notifications" back="/">
      <EmptyState icon={Bell} title="No notifications" message="Messages from the Lowtide team will appear here." />
    </Page>
  );
}

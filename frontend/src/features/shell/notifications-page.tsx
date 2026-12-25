import { useEffect } from 'react';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Bell } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { formatAgo } from '@/lib/dates';
import { useMarkRead, useNotifications } from './notifications';
import { Page } from './page';

export function NotificationsPage() {
  const list = useNotifications();
  const { mutate: markRead } = useMarkRead();
  const hasNew = list.data?.some((item) => !item.is_read) ?? false;
  // Seen is read. The list keeps its marks until it is opened again.
  useEffect(() => {
    if (hasNew) markRead();
  }, [hasNew, markRead]);

  return (
    <Page title="Notifications" back="/">
      {list.isPending ? (
        <div role="status" aria-label="Loading notifications" className="space-y-3">
          {[1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-20" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState
          title="Couldn’t load your notifications"
          message="Check your connection and try again."
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : list.data.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications" message="Messages from the team will appear here." />
      ) : (
        <ul className="grid gap-3 desk:grid-cols-2">
          {list.data.map((item) => (
            <li key={item.id} className="min-w-0 overflow-hidden rounded-panel bg-surface">
              {item.image && (
                <img src={item.image} alt="" loading="lazy" className="aspect-video w-full bg-raised object-cover" />
              )}
              <div className="space-y-1 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-title-md break-words">{item.title}</h2>
                  {!item.is_read && <span className="shrink-0 text-label-md text-accent">New</span>}
                </div>
                <p className="text-body-md break-words whitespace-pre-line text-muted">{item.body}</p>
                <p className="text-body-sm text-muted">{formatAgo(item.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

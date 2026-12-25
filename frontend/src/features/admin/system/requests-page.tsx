import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chips, Segmented } from '@/components/ui/choice';
import { Dialog } from '@/components/ui/dialog';
import { ChevronRight, Inbox } from '@/components/ui/icons';
import { NotificationsLink } from '@/features/shell/app-header';
import { api, unwrap } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import { formatAgo, formatMoment } from '@/lib/dates';
import { Loaded, PageBody, panel, SubHeader } from '../admin-page';
import { ShowMore } from '../show-more';
import { type Schemas, useAction } from '../use-admin';
import { usePages } from '../use-pages';

type Request = Schemas['RequestOut'];
type Status = Request['status'];

const kinds = [
  { value: 'song', label: 'Song requests' },
  { value: 'report', label: 'Reported songs' },
  { value: 'feedback', label: 'Feedback' },
] as const;
const filters = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
] as const;
const statuses: Record<Status, { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-accent font-semibold text-on-accent' },
  in_progress: {
    label: 'In progress',
    className: 'border border-highest bg-raised',
  },
  resolved: { label: 'Resolved', className: 'bg-bar text-muted' },
};

function heading(request: Request): string {
  if (request.kind === 'feedback') return 'Feedback';
  return [request.song_title ?? 'A deleted song', request.artist_name].filter(Boolean).join(' — ');
}

export function RequestsPage() {
  const [kind, setKind] = useState<Request['kind']>('song');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [open, setOpen] = useState<Request | null>(null);
  const requests = usePages(['admin', 'requests', kind, filter], (cursor) =>
    unwrap(
      api.GET('/api/v1/admin/requests', {
        params: {
          query: {
            kind,
            ...(filter !== 'all' && { status: filter }),
            ...(cursor && { cursor }),
          },
        },
      }),
    ),
  );
  return (
    <>
      <SubHeader title="Requests & Reports" tag>
        <span className="-mr-2">
          <NotificationsLink />
        </span>
      </SubHeader>
      <PageBody gap="sm">
        <Segmented label="Kind" options={kinds} value={kind} onChange={setKind} size="touch" />
        <div className="pb-1">
          <Chips label="Status" options={filters} value={filter} onChange={setFilter} tone="light" size="touch" />
        </div>
        <Loaded query={requests} what="the requests" rowClass="h-41">
          {({ items }) =>
            items.length === 0 ? (
              <div className={cx(panel, 'flex flex-col items-center p-6 text-center')}>
                <Inbox className="mb-2 size-6 text-muted" />
                <p className="text-title-sm">{filter === 'all' ? 'Nothing here yet' : 'No items found'}</p>
                <p className="mt-1 text-body-sm text-muted">{filter === 'all' ? 'What listeners send appears here.' : 'There are no entries matching this filter.'}</p>
              </div>
            ) : (
              <>
                <ul className="grid gap-3 desk:grid-cols-2">
                  {items.map((request) => (
                    <RequestCard
                      key={request.id}
                      request={request}
                      onReview={() => {
                        setOpen(request);
                      }}
                    />
                  ))}
                </ul>
                <ShowMore pages={requests} />
              </>
            )
          }
        </Loaded>
      </PageBody>
      {open && (
        <Review
          request={open}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

function RequestCard({ request, onReview }: { request: Request; onReview: () => void }) {
  const { label, className } = statuses[request.status];
  const name = request.user_name ?? 'Deleted account';
  return (
    <li className={cx(panel, 'flex min-w-0 flex-col gap-2 p-3')}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar name={name} size="sm" />
          <span className="truncate text-label-md">{name}</span>
        </div>
        <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-label-sm', className)}>{label}</span>
      </div>
      <div className="flex-1">
        <h2 className="text-title-md break-words">{heading(request)}</h2>
        {request.message && <p className="mt-1 line-clamp-2 text-body-sm break-words text-muted">{request.message}</p>}
      </div>
      <div className="flex items-center justify-between pt-1">
        <span className="text-label-sm text-muted">{formatAgo(request.created_at)}</span>
        <button
          type="button"
          aria-label={`Review: ${heading(request)}, from ${name}`}
          onClick={onReview}
          className="-mr-2 flex min-h-touch items-center gap-1 rounded-full px-3 text-label-md text-accent transition active:scale-95 over:bg-raised"
        >
          Review
          <ChevronRight className="size-4.5" />
        </button>
      </div>
    </li>
  );
}

const next = filters.filter(({ value }) => value !== 'all') as {
  value: Status;
  label: string;
}[];

function Review({ request, onClose }: { request: Request; onClose: () => void }) {
  const [status, setStatus] = useState<Status>(request.status);
  const save = useAction(
    () =>
      unwrap(
        api.PATCH('/api/v1/admin/requests/{request_id}', {
          params: { path: { request_id: request.id } },
          body: { status },
        }),
      ),
    { success: `Moved to ${statuses[status].label}`, onSuccess: onClose },
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={heading(request)}
      description={`${request.user_name ?? 'Deleted account'}, ${formatMoment(request.created_at)}`}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={status === request.status}
            onClick={() => {
              save.mutate();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <p className="text-body-md break-words whitespace-pre-line">{request.message ?? 'No message.'}</p>
      {request.song_id && (
        <Link
          to={`/admin/songs/${request.song_id}`}
          className="inline-flex min-h-touch items-center self-start text-label-lg text-accent over:underline"
        >
          Open the song
        </Link>
      )}
      <Segmented label="Status" options={next} value={status} onChange={setStatus} size="touch" />
    </Dialog>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { FileButton } from '@/components/ui/file-drop';
import { AddPhoto, Battery, LoaderCircle, MusicNote, Send, Signal, Wifi } from '@/components/ui/icons';
import { NotificationsLink } from '@/features/shell/app-header';
import { useAppConfig } from '@/features/shell/app-config';
import { useObjectUrl } from '@/hooks/use-object-url';
import { api, unwrap } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import { formatMoment, fromLocalInput, isFuture, nowInput } from '@/lib/dates';
import { formatPercent } from '@/lib/format';
import { Loaded, Nothing, PageBody, panel, SubHeader } from '../admin-page';
import { IMAGE_ACCEPT, imageProblem } from '../upload/files';
import { sendImage } from '../upload/send';
import { type Schemas, useAction } from '../use-admin';

type Audience = Schemas['Audience'];
const audiences: { value: Audience; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];
const MAX_IMAGE_BYTES = 2_000_000;

type Draft = {
  title: string;
  body: string;
  audience: Audience;
  later: boolean;
  at: string;
};
const empty: Draft = {
  title: '',
  body: '',
  audience: 'all',
  later: false,
  at: '',
};

export function AdminNotificationsPage() {
  const [draft, setDraft] = useState<Draft>(empty);
  return (
    <>
      <SubHeader title="Notifications" tag>
        <span className="-mr-2">
          <NotificationsLink />
        </span>
      </SubHeader>
      <PageBody gap="lg">
        <div className="grid items-start gap-6 desk:grid-cols-2">
          <div className="space-y-6">
            <Preview draft={draft} />
            <Compose draft={draft} onChange={setDraft} />
          </div>
          <History />
        </div>
      </PageBody>
    </>
  );
}

function Preview({ draft }: { draft: Draft }) {
  const { name } = useAppConfig();
  return (
    <section aria-label="Lock screen preview" className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-label-sm text-muted">Lock Screen Preview</h2>
        <span className="flex items-center gap-1 text-label-sm text-accent">
          <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-accent" />
          Live
        </span>
      </div>
      <div className={cx(panel, 'space-y-3 p-3.5')}>
        <div aria-hidden="true" className="flex items-center justify-between text-label-sm text-muted">
          <span>9:41 AM</span>
          <span className="flex items-center gap-1">
            <Signal className="size-4" />
            <Wifi className="size-4" />
            <Battery className="size-4" />
          </span>
        </div>
        <div className="flex items-start gap-3 rounded-panel border border-raised bg-bar p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-art bg-accent text-stage">
            <MusicNote className="size-5.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-label-sm text-muted">
              <span className="truncate">{name}</span>
              <span>now</span>
            </div>
            <p className="mt-0.5 truncate text-title-sm">{draft.title.trim() || 'Notification Title'}</p>
            <p className="mt-0.5 line-clamp-2 text-body-sm break-words text-muted">
              {draft.body.trim() || 'Your notification message will appear here.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Compose({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const [image, setImage] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const url = useObjectUrl(image);
  const set = (change: Partial<Draft>) => {
    onChange({ ...draft, ...change });
  };
  const late = draft.later && (!draft.at || !isFuture(fromLocalInput(draft.at)));

  const send = useAction(
    async () =>
      unwrap(
        api.POST('/api/v1/admin/notifications', {
          body: {
            title: draft.title,
            body: draft.body,
            audience: draft.audience,
            ...(image && { image_id: await sendImage(image) }),
            ...(draft.later && { send_at: fromLocalInput(draft.at) }),
          },
        }),
      ),
    {
      success: ({ delivered, recipients, send_at }) =>
        delivered
          ? `Sent to ${String(recipients)} ${recipients === 1 ? 'person' : 'people'}`
          : `Scheduled for ${formatMoment(send_at)}`,
      onSuccess: () => {
        onChange(empty);
        setImage(null);
        setChecked(false);
      },
    },
  );

  return (
    <section aria-label="Compose notification" className={cx(panel, 'space-y-4 p-4')}>
      <h2 className="text-title-md">Compose Push</h2>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (draft.title.trim() && draft.body.trim() && !late && !send.isPending) send.mutate();
        }}
      >
        <TextField
          label="Title"
          size="mid"
          background="stage"
          placeholder="Enter notification title..."
          maxLength={120}
          value={draft.title}
          error={checked && !draft.title.trim() ? 'Write a title.' : undefined}
          onChange={(event) => {
            set({ title: event.target.value });
          }}
        />
        <TextArea
          label="Message"
          background="stage"
          placeholder="Write your push notification message..."
          rows={3}
          maxLength={1000}
          value={draft.body}
          error={checked && !draft.body.trim() ? 'Write a message.' : undefined}
          onChange={(event) => {
            set({ body: event.target.value });
          }}
        />
        <div className="space-y-1.5">
          <span className="block text-label-md text-muted">Rich Media (Optional)</span>
          <FileButton
            label={image ? 'Choose another picture' : 'Upload artwork or banner'}
            accept={IMAGE_ACCEPT}
            className="w-full flex-col gap-1.5 rounded-panel border border-dashed border-control bg-stage px-3 py-4 over:border-ink"
            onFiles={([file]) => {
              if (!file) return;
              const problem = imageProblem(file, MAX_IMAGE_BYTES);
              setImageError(problem);
              if (!problem) setImage(file);
            }}
          >
            {url ? (
              <img src={url} alt="" className="aspect-video w-full rounded-art object-cover" />
            ) : (
              <>
                <span className="grid size-10 place-items-center rounded-full bg-bar text-muted">
                  <AddPhoto />
                </span>
                <span className="text-label-md">Upload artwork or banner</span>
                <span className="text-label-sm text-muted">PNG, JPG up to 2MB (16:9)</span>
              </>
            )}
          </FileButton>
          {imageError && (
            <p role="alert" className="text-body-sm text-error">
              {imageError}
            </p>
          )}
          {image && (
            <Button
              variant="quiet"
              pill
              onClick={() => {
                setImage(null);
              }}
            >
              Remove picture
            </Button>
          )}
        </div>
        <div role="group" aria-label="Audience" className="space-y-2">
          <span aria-hidden="true" className="block text-label-md text-muted">
            Audience
          </span>
          <div className="flex items-center gap-2">
            {audiences.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={draft.audience === value}
                onClick={() => {
                  set({ audience: value });
                }}
                className={cx(
                  'min-h-touch rounded-full px-4 py-2 text-label-lg transition active:scale-95',
                  draft.audience === value ? 'bg-ink text-stage' : 'border border-raised bg-stage over:bg-raised',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2.5">
          <span aria-hidden="true" className="block text-label-md text-muted">
            Delivery
          </span>
          <div
            role="group"
            aria-label="Delivery"
            className="grid grid-cols-2 gap-2 rounded-full border border-raised bg-stage p-1"
          >
            {[false, true].map((later) => (
              <button
                key={String(later)}
                type="button"
                aria-pressed={draft.later === later}
                onClick={() => {
                  set({ later });
                }}
                className={cx(
                  'relative min-h-10 rounded-full text-label-md transition before:absolute before:inset-x-0 before:-inset-y-1',
                  draft.later === later ? 'bg-raised' : 'text-muted over:text-ink',
                )}
              >
                {later ? 'Schedule' : 'Send now'}
              </button>
            ))}
          </div>
          {draft.later && (
            <TextField
              label="Date and time"
              type="datetime-local"
              background="stage"
              hint="India time (Asia/Kolkata)"
              min={nowInput()}
              value={draft.at}
              error={checked && late ? 'Choose a time in the future.' : undefined}
              onChange={(event) => {
                set({ at: event.target.value });
              }}
            />
          )}
        </div>
        <button
          type="submit"
          aria-busy={send.isPending}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-label-lg text-stage transition active:scale-[0.98] over:opacity-90"
        >
          {send.isPending ? <LoaderCircle className="size-5 animate-spin" /> : <Send className="size-5" />}
          {draft.later ? 'Schedule Notification' : 'Send Notification'}
        </button>
        <p className="text-body-sm text-muted">
          For now it arrives under the bell in the app, not on the lock screen of a phone. Active means used in the last
          30 days.
        </p>
      </form>
    </section>
  );
}

function History() {
  const history = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/notifications')),
  });
  const cancel = useAction(
    (id: string) =>
      unwrap(
        api.DELETE('/api/v1/admin/notifications/{broadcast_id}', {
          params: { path: { broadcast_id: id } },
        }),
      ),
    { success: 'The notification will not be sent' },
  );
  return (
    <section aria-labelledby="history" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="history" className="text-title-md">
          Recent History
        </h2>
        <span className="text-label-sm text-muted">Last 30 days</span>
      </div>
      <Loaded query={history} what="the history" rowClass="h-17">
        {(items) =>
          items.length === 0 ? (
            <Nothing>Nothing was sent yet.</Nothing>
          ) : (
            <ul className="space-y-2.5">
              {items.map((item, index) => (
                <li key={item.id} className={cx(panel, 'flex items-center justify-between gap-3 p-3.5')}>
                  <div className="min-w-0 space-y-1">
                    <h3 className="truncate text-title-sm">{item.title}</h3>
                    <p className="flex items-center gap-2 text-body-sm text-muted">
                      <span>{formatMoment(item.send_at)}</span>
                      <span aria-hidden="true">•</span>
                      <span>{audiences.find(({ value }) => value === item.audience)?.label}</span>
                    </p>
                  </div>
                  {item.delivered ? (
                    <p className="shrink-0 text-right">
                      <span className={cx('block text-title-sm', index === 0 && 'text-accent')}>
                        {item.recipients > 0 ? formatPercent((item.opened / item.recipients) * 100) : '–'}
                      </span>
                      <span className="block text-label-sm text-muted">open rate</span>
                    </p>
                  ) : (
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone="info">Scheduled</Badge>
                      <Button
                        variant="secondary"
                        pill
                        loading={cancel.isPending && cancel.variables === item.id}
                        onClick={() => {
                          cancel.mutate(item.id);
                        }}
                      >
                        Cancel
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

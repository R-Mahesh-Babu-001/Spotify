import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { FileButton } from '@/components/ui/file-drop';
import { Database, type IconType, LoaderCircle, MusicNote, ShieldPerson, Tune, Upload } from '@/components/ui/icons';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Switch } from '@/components/ui/switch';
import { NotificationsLink } from '@/features/shell/app-header';
import { useObjectUrl } from '@/hooks/use-object-url';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { cx } from '@/lib/cx';
import { formatBytes, formatPercent } from '@/lib/format';
import { Loaded, PageBody, panel, SubHeader } from '../admin-page';
import { useStorage } from '../upload/audio-field';
import { IMAGE_ACCEPT, imageProblem } from '../upload/files';
import { sendImage } from '../upload/send';
import { type Schemas, useAction } from '../use-admin';

const limits = [50, 100, 200, 500] as const;

export function SettingsPage() {
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/settings')),
  });
  return (
    <>
      <SubHeader title="Settings" tag>
        <span className="-mr-2">
          <NotificationsLink />
        </span>
      </SubHeader>
      <PageBody gap="sm">
        <div className="mx-auto max-w-2xl">
          <Loaded query={settings} what="the settings" rowClass="h-40">
            {(data) => <SettingsForm settings={data} />}
          </Loaded>
        </div>
      </PageBody>
    </>
  );
}

function Group({
  icon: Icon,
  title,
  end,
  children,
}: {
  icon: IconType;
  title: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={cx(panel, 'space-y-4 p-4')}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="size-5 text-accent" />
          <h2 className="text-title-md">{title}</h2>
        </div>
        {end}
      </div>
      {children}
    </section>
  );
}

const MAX_LOGO_BYTES = 2_000_000;

function SettingsForm({ settings }: { settings: Schemas['AppSettingsOut'] }) {
  const [name, setName] = useState(settings.app_name);
  const [limit, setLimit] = useState(settings.upload_max_mb);
  const [signups, setSignups] = useState(settings.allow_signups);
  const [maintenance, setMaintenance] = useState(settings.maintenance_mode);
  // `null` brings the first logo back.
  const [logo, setLogo] = useState<File | null | undefined>();
  const [logoError, setLogoError] = useState<string | null>(null);
  const url = useObjectUrl(logo ?? null);
  const picture = logo === null ? null : url ? { src: url, srcSet: '' } : toArtwork(settings.logo);
  const known = limits.find((value) => value === limit);

  const save = useAction(
    async () =>
      unwrap(
        api.PATCH('/api/v1/admin/settings', {
          body: {
            app_name: name,
            allow_signups: signups,
            maintenance_mode: maintenance,
            ...(known && known !== settings.upload_max_mb && { upload_max_mb: known }),
            ...(logo !== undefined && {
              logo_id: logo && (await sendImage(logo)),
            }),
          },
        }),
      ),
    {
      success: 'Settings saved',
      onSuccess: () => {
        setLogo(undefined);
      },
    },
  );

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !save.isPending) save.mutate();
      }}
    >
      <Group icon={Tune} title="App Identity">
        <TextField
          label="App Name"
          size="mid"
          background="bar"
          maxLength={40}
          value={name}
          error={name.trim() ? undefined : 'Enter a name.'}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <div className="space-y-2">
          <span className="block text-label-md text-muted">App Logo</span>
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-panel border border-raised bg-bar">
              {picture ? (
                <Artwork artwork={picture} sizes="40px" className="size-10" />
              ) : (
                <span className="grid size-10 place-items-center rounded-art bg-accent text-stage">
                  <MusicNote filled />
                </span>
              )}
            </span>
            <div className="flex-1">
              <div className="flex flex-wrap gap-2">
                <FileButton
                  pill
                  label="Upload Logo"
                  accept={IMAGE_ACCEPT}
                  className="gap-2 rounded-full border border-raised bg-bar px-4 py-2 text-label-lg over:bg-raised"
                  onFiles={([file]) => {
                    if (!file) return;
                    const problem = imageProblem(file, MAX_LOGO_BYTES);
                    setLogoError(problem);
                    if (!problem) setLogo(file);
                  }}
                >
                  <Upload className="size-4.5" />
                  Upload Logo
                </FileButton>
                {picture && (
                  <Button
                    variant="quiet"
                    pill
                    onClick={() => {
                      setLogo(null);
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
              <p className={cx('mt-1 text-label-sm', logoError ? 'text-error' : 'text-muted')}>
                {logoError ?? 'PNG, JPG or WebP, max 2 MB'}
              </p>
            </div>
          </div>
        </div>
      </Group>
      <StorageGroup>
        <SelectField
          label="Upload Size Limit"
          background="bar"
          value={limit}
          onChange={(event) => {
            setLimit(Number(event.target.value));
          }}
        >
          {!known && <option value={limit}>{limit} MB</option>}
          {limits.map((value) => (
            <option key={value} value={value}>
              {value} MB
            </option>
          ))}
        </SelectField>
      </StorageGroup>
      <Group icon={ShieldPerson} title="Access & System">
        <Switch
          label="Allow new signups"
          hint="Enable public user registration"
          large
          checked={signups}
          onChange={setSignups}
        />
        <div className="h-px bg-raised" />
        <Switch
          label="Maintenance mode"
          hint="Warning: Locks out all non-admin users"
          large
          danger
          checked={maintenance}
          onChange={setMaintenance}
        />
      </Group>
      <div className="pt-2">
        <button
          type="submit"
          aria-busy={save.isPending}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 py-3.5 text-label-lg text-stage transition active:scale-[0.98] over:opacity-90"
        >
          {save.isPending && <LoaderCircle className="size-5 animate-spin" />}
          Save Changes
        </button>
      </div>
    </form>
  );
}

function StorageGroup({ children }: { children: ReactNode }) {
  const { data } = useStorage();
  const share = data ? (data.used_bytes / data.limit_bytes) * 100 : 0;
  return (
    <Group
      icon={Database}
      title="Storage"
      end={
        data && (
          <span className="text-body-sm text-muted">
            {formatBytes(data.used_bytes)} / {formatBytes(data.limit_bytes)}
          </span>
        )
      }
    >
      <div className="space-y-2">
        <ProgressBar value={share} label="Storage used" tone={data?.warning ? 'error' : 'accent'} />
        <div className="flex justify-between text-label-sm text-muted">
          <span>{formatPercent(share)} used</span>
          <span>{data && `${formatBytes(Math.max(0, data.limit_bytes - data.used_bytes))} free`}</span>
        </div>
        {data?.warning && (
          <p role="status" className="text-body-sm text-error">
            {data.full ? 'The storage is full. New uploads are refused.' : 'The storage is more than 80% full.'}
          </p>
        )}
      </div>
      {children}
    </Group>
  );
}

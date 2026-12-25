import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SelectField, TextField } from '@/components/ui/field';
import { api, unwrap } from '@/lib/api/client';
import { useSession } from '@/lib/api/session';
import { cx } from '@/lib/cx';
import { formatAgo } from '@/lib/dates';
import { count } from '@/lib/format';
import { allows, type Role, roleNames } from '../access';
import { headerButton, Loaded, PageBody, panel, SubHeader } from '../admin-page';
import { ShowMore } from '../show-more';
import { problemText, type Schemas, useAction } from '../use-admin';
import { usePages } from '../use-pages';
import { describeEntry } from './audit-text';

type TeamRole = 'owner' | 'editor' | 'viewer';
const roles: { value: TeamRole; note: string }[] = [
  { value: 'owner', note: 'Full control' },
  { value: 'editor', note: 'Catalog & community' },
  { value: 'viewer', note: 'Read-only' },
];

/** What the server allows. Change it together with the endpoints. */
const permissions: { label: string; hint: string; needs: Role }[] = [
  {
    label: 'Manage songs',
    hint: 'Upload, edit, and publish tracks',
    needs: 'editor',
  },
  {
    label: 'Help listeners',
    hint: 'Messages and password resets',
    needs: 'editor',
  },
  {
    label: 'Manage users',
    hint: 'Block, invite admins, assign roles',
    needs: 'owner',
  },
  {
    label: 'View analytics',
    hint: 'Plays, listening time and searches',
    needs: 'viewer',
  },
  {
    label: 'System settings',
    hint: 'Name, signups and maintenance',
    needs: 'owner',
  },
];

export function RolesPage() {
  const [role, setRole] = useState<TeamRole>('owner');
  const [open, setOpen] = useState<'invite' | Schemas['TeamMember'] | null>(null);
  const team = useQuery({
    queryKey: ['admin', 'team'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/team')),
  });
  const members = team.data ?? [];
  const chosen = roles.find(({ value }) => value === role);
  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <SubHeader title="Admins & Roles">
        <button
          type="button"
          className={headerButton('stage')}
          onClick={() => {
            setOpen('invite');
          }}
        >
          + Invite
        </button>
      </SubHeader>
      <PageBody gap="lg">
        <div className="grid items-start gap-6 desk:grid-cols-2">
          <section aria-labelledby="roles-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="roles-heading" className="text-title-md">
                Role Permissions
              </h2>
              <span className="text-label-sm text-muted">{roles.length} roles</span>
            </div>
            <div role="group" aria-label="Select role" className="grid grid-cols-3 gap-2">
              {roles.map(({ value }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={role === value}
                  onClick={() => {
                    setRole(value);
                  }}
                  className={cx(
                    'flex min-h-touch flex-col items-start justify-center rounded-panel border bg-surface px-3 py-2.5 transition active:scale-95',
                    role === value ? 'border-accent' : 'border-raised over:bg-raised',
                  )}
                >
                  <span className={cx('text-label-lg', role === value && 'text-accent')}>{roleNames[value]}</span>
                  <span className="text-label-sm text-muted">
                    {count(members.filter((member) => member.role === value).length, 'member')}
                  </span>
                </button>
              ))}
            </div>
            <div className={cx(panel, 'space-y-1 p-4')}>
              <div className="mb-1 flex items-center justify-between border-b border-raised pb-2">
                <h3 className="text-title-sm">{roleNames[role]} Access</h3>
                <span className="text-label-sm text-accent">{chosen?.note}</span>
              </div>
              <ul className="space-y-1">
                {permissions.map(({ label, hint, needs }) => (
                  <Permission key={label} label={label} hint={hint} on={allows(role, needs)} />
                ))}
              </ul>
            </div>
          </section>

          <section aria-labelledby="team-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="team-heading" className="text-title-md">
                Admin Team
              </h2>
              <span className="text-label-sm text-muted">{count(members.length, 'member')}</span>
            </div>
            <Loaded query={team} what="the team" rowClass="h-16">
              {(items) => (
                <ul className={cx(panel, 'divide-y divide-raised overflow-hidden')}>
                  {items.map((member) => (
                    <li key={member.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(member);
                        }}
                        className="flex min-h-16 w-full items-center justify-between p-3 text-left -outline-offset-2 transition-colors over:bg-bar"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <Avatar name={member.display_name} />
                          <span className="min-w-0">
                            <span className="block truncate text-title-sm">{member.display_name}</span>
                            <span className="block truncate text-body-sm text-muted">{member.email}</span>
                          </span>
                        </span>
                        <span className="ml-2">
                          <span className="sr-only">Change role, now </span>
                          <span
                            className={cx(
                              'inline-block rounded-full px-2.5 py-1 text-label-sm',
                              member.role === 'owner' && 'bg-accent font-semibold text-stage',
                              member.role === 'editor' && 'bg-raised',
                              member.role === 'viewer' && 'border border-raised bg-bar text-muted',
                            )}
                          >
                            {roleNames[member.role]}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Loaded>
          </section>
          <div className="desk:col-span-2">
            <ActivityLog />
          </div>
        </div>
      </PageBody>
      {open === 'invite' && <InviteDialog onClose={close} />}
      {open && open !== 'invite' && <RoleDialog member={open} onClose={close} />}
    </>
  );
}

/** Looks like the switch of the design, but only shows what a role may do: roles are fixed. */
function Permission({ label, hint, on }: { label: string; hint: string; on: boolean }) {
  return (
    <li className="flex min-h-12 items-center justify-between gap-3">
      <span>
        <span className="block text-body-md">{label}</span>
        <span className="block text-body-sm text-muted">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={cx('flex h-6 w-11 shrink-0 rounded-full p-0.5', on ? 'justify-end bg-accent' : 'bg-raised')}
      >
        <span className={cx('size-5 rounded-full', on ? 'bg-stage' : 'bg-control')} />
      </span>
      <span className="sr-only">{on ? 'Allowed' : 'Not allowed'}</span>
    </li>
  );
}

function ActivityLog() {
  const log = usePages(['admin', 'audit'], (cursor) =>
    unwrap(
      api.GET('/api/v1/admin/audit-log', {
        params: { query: { limit: 20, ...(cursor && { cursor }) } },
      }),
    ),
  );
  return (
    <section aria-labelledby="activity-heading" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="activity-heading" className="text-title-md">
          Activity Log
        </h2>
        <span className="text-label-sm text-muted">Recent</span>
      </div>
      <Loaded query={log} what="the activity log" rowClass="h-10">
        {({ items }) => (
          <>
            <ul className={cx(panel, 'space-y-4 p-4')}>
              {items.length === 0 && <li className="text-body-md text-muted">No changes yet.</li>}
              {items.map((entry, index) => {
                const { verb, target, end, area } = describeEntry(entry);
                return (
                  <li key={entry.id} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={cx('mt-1.5 size-2 shrink-0 rounded-full', index === 0 ? 'bg-accent' : 'bg-muted')}
                    />
                    <span className="min-w-0">
                      <span className="block text-body-md break-words">
                        {entry.actor_name} {verb}{' '}
                        <span className={cx('font-medium', index === 0 && 'text-accent')}>{target}</span> {end}
                      </span>
                      <span className="block text-body-sm text-muted">
                        {formatAgo(entry.created_at)} • {area}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <ShowMore pages={log} />
          </>
        )}
      </Loaded>
    </section>
  );
}

function RoleSelect({
  value,
  onChange,
  none = false,
}: {
  value: Role;
  onChange: (role: Role) => void;
  none?: boolean;
}) {
  const options: Role[] = none ? ['owner', 'editor', 'viewer', 'user'] : ['owner', 'editor', 'viewer'];
  return (
    <SelectField
      label="Role"
      background="bar"
      value={value}
      onChange={(event) => {
        const role = options.find((option) => option === event.target.value);
        if (role) onChange(role);
      }}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option === 'user' ? 'No access (listener)' : roleNames[option]}
        </option>
      ))}
    </SelectField>
  );
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [checked, setChecked] = useState(false);
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());
  const invite = useAction(
    () =>
      unwrap(
        api.POST('/api/v1/admin/team', {
          body: {
            email: email.trim(),
            role: role === 'user' ? 'viewer' : role,
          },
        }),
      ),
    {
      success: `An invitation is on its way to ${email.trim()}`,
      onSuccess: onClose,
      quiet: true,
    },
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Invite to the team"
      description="They get an email with a link to choose a password. It works for 3 days."
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="invite" loading={invite.isPending}>
            Send invitation
          </Button>
        </>
      }
    >
      <form
        id="invite"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (valid && !invite.isPending) invite.mutate();
        }}
      >
        {invite.isError && (
          <p role="alert" className="text-body-md text-error">
            {problemText(invite.error)}
          </p>
        )}
        <TextField
          label="Email"
          type="email"
          required
          background="bar"
          autoComplete="off"
          value={email}
          error={checked && !valid ? 'Enter an email address.' : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <RoleSelect value={role} onChange={setRole} />
      </form>
    </Dialog>
  );
}

function RoleDialog({ member, onClose }: { member: Schemas['TeamMember']; onClose: () => void }) {
  const isMe = useSession((state) => state.user?.id === member.id);
  const [role, setRole] = useState<Role>(member.role);
  const save = useAction(
    () =>
      unwrap(
        api.PATCH('/api/v1/admin/users/{user_id}/role', {
          params: { path: { user_id: member.id } },
          body: { role },
        }),
      ),
    {
      success: `${member.display_name} is ${role === 'user' ? 'no longer on the team' : `now ${roleNames[role]}`}`,
      onSuccess: onClose,
    },
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={member.display_name}
      description={isMe ? 'This is you. Another owner can change your role.' : member.email}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {isMe ? 'Close' : 'Cancel'}
          </Button>
          {!isMe && (
            <Button
              disabled={role === member.role}
              loading={save.isPending}
              onClick={() => {
                save.mutate();
              }}
            >
              Save
            </Button>
          )}
        </>
      }
    >
      {!isMe && <RoleSelect none value={role} onChange={setRole} />}
    </Dialog>
  );
}

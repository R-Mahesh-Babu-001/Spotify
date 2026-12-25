import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { initials } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  AdminPanel,
  Campaign,
  ChevronRight,
  Download,
  Heart,
  History,
  Install,
  type IconType,
  LogOut,
  MusicNote,
  Pencil,
  Shield,
} from '@/components/ui/icons';
import { Dialog } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { showToast } from '@/components/ui/toast-store';
import { allows, roleNames } from '@/features/admin/access';
import { downloads } from '@/features/downloads';
import { player } from '@/features/player/player-engine';
import { forgetPlayer } from '@/features/player/session';
import { installLabel } from '@/features/pwa/install';
import { InstallApp } from '@/features/pwa/install-app';
import { clearRecentSearches } from '@/features/search/recent-searches';
import { Page } from '@/features/shell/page';
import { tellTeam } from '@/features/shell/tell-team';
import { api, ApiError, unwrap } from '@/lib/api/client';
import { CREDIT } from '@/lib/app-name';
import { tracker } from '@/features/tracking';
import { endSession, type User, useSession } from '@/lib/api/session';

const links = [
  { to: '/recent', label: 'Recently played', icon: History },
  { to: '/liked', label: 'Liked songs', icon: Heart },
  { to: '/downloads', label: 'Downloads', icon: Download },
  { to: '/privacy', label: 'Privacy', icon: Shield },
];

const line =
  'flex min-h-14 w-full items-center gap-3 px-4 text-left text-title-sm transition-colors -outline-offset-2 over:bg-raised';

function LineContent({ icon: Icon, children }: { icon: IconType; children: ReactNode }) {
  return (
    <>
      <Icon className="size-5 text-muted" />
      <span className="flex-1">{children}</span>
      <ChevronRight className="size-5 text-muted" />
    </>
  );
}

export function ProfilePage() {
  const user = useSession((state) => state.user);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function logOut() {
    setLeaving(true);
    try {
      player.pause();
      await tracker.stop({ forget: true });
      await unwrap(api.POST('/api/v1/auth/logout'));
      await downloads.forget().catch(() => {
        showToast({ tone: 'error', message: 'Some downloads are still on this device. Clear this site’s data in your browser.' });
      });
      clearRecentSearches();
      forgetPlayer();
      queryClient.clear();
      endSession();
    } catch {
      if (user) tracker.start(user.id);
      setLeaving(false);
      showToast({
        tone: 'error',
        message: 'Couldn’t log out. Check your connection.',
      });
    }
  }

  if (!user) return null;
  return (
    <Page title="Profile">
      <section aria-label="Account" className="mb-6 flex items-center gap-4 rounded-panel bg-surface p-4">
        <span
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full bg-highest text-headline-sm"
        >
          {initials(user.display_name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-title-lg">{user.display_name}</p>
          <p className="truncate text-body-sm text-muted">{user.email}</p>
          {user.role !== 'user' && <p className="text-body-sm text-muted">{roleNames[user.role]}</p>}
        </div>
        <IconButton
          icon={Pencil}
          label="Edit name"
          onClick={() => {
            setEditing(true);
          }}
        />
      </section>
      <nav aria-label="Your account" className="mb-8 overflow-hidden rounded-panel bg-surface">
        {allows(user.role, 'viewer') && (
          <Link to="/admin" className={line}>
            <LineContent icon={AdminPanel}>Admin</LineContent>
          </Link>
        )}
        {links.map(({ to, label, icon }) => (
          <Link key={to} to={to} className={line}>
            <LineContent icon={icon}>{label}</LineContent>
          </Link>
        ))}
        <button
          type="button"
          className={line}
          onClick={() => {
            tellTeam({ kind: 'song', title: '' });
          }}
        >
          <LineContent icon={MusicNote}>Request a song</LineContent>
        </button>
        <button
          type="button"
          className={line}
          onClick={() => {
            tellTeam({ kind: 'feedback' });
          }}
        >
          <LineContent icon={Campaign}>Send feedback</LineContent>
        </button>
        <InstallApp>
          {(start) => (
            <button type="button" className={line} onClick={start}>
              <LineContent icon={Install}>{installLabel()}</LineContent>
            </button>
          )}
        </InstallApp>
      </nav>
      <Button variant="secondary" icon={LogOut} loading={leaving} onClick={() => void logOut()}>
        Log out
      </Button>
      <p className="mt-8 text-center text-body-sm text-neutral">{CREDIT}</p>
      {editing && (
        <EditName
          user={user}
          onClose={() => {
            setEditing(false);
          }}
        />
      )}
    </Page>
  );
}

function EditName({ user, onClose }: { user: User; onClose: () => void }) {
  const [name, setName] = useState(user.display_name);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!name.trim()) {
      setError('Enter your name.');
      return;
    }
    setSaving(true);
    try {
      const saved = await unwrap(api.PATCH('/api/v1/me', { body: { display_name: name } }));
      useSession.setState({ user: saved });
      onClose();
    } catch (problem) {
      setSaving(false);
      setError(problem instanceof ApiError ? problem.message : 'Couldn’t save it. Check your connection.');
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Edit name"
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-name" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form
        id="edit-name"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          label="Name"
          autoComplete="name"
          maxLength={80}
          value={name}
          error={error}
          onChange={(event) => {
            setError(undefined);
            setName(event.target.value);
          }}
        />
      </form>
    </Dialog>
  );
}

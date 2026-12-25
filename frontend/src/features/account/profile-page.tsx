import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { LogOut } from '@/components/ui/icons';
import { showToast } from '@/components/ui/toast-store';
import { player } from '@/features/player/player-engine';
import { Page } from '@/features/shell/page';
import { api, unwrap } from '@/lib/api/client';
import { endSession, useSession } from '@/lib/api/session';

const roleNames = { user: 'Listener', viewer: 'Viewer', editor: 'Editor', owner: 'Owner' };

export function ProfilePage() {
  const user = useSession((state) => state.user);
  const queryClient = useQueryClient();
  const [leaving, setLeaving] = useState(false);

  async function logOut() {
    setLeaving(true);
    try {
      await unwrap(api.POST('/api/v1/auth/logout'));
      player.clear();
      queryClient.clear();
      endSession();
    } catch {
      setLeaving(false);
      showToast({ tone: 'error', message: 'Couldn’t log out. Check your connection.' });
    }
  }

  if (!user) return null;
  return (
    <Page title="Profile">
      <dl className="mb-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-panel bg-surface p-4">
        <dt className="text-muted">Name</dt>
        <dd className="min-w-0 break-words">{user.display_name}</dd>
        <dt className="text-muted">Email</dt>
        <dd className="min-w-0 break-words">{user.email}</dd>
        <dt className="text-muted">Role</dt>
        <dd>{roleNames[user.role]}</dd>
      </dl>
      <Button variant="secondary" icon={LogOut} loading={leaving} onClick={() => void logOut()}>
        Log out
      </Button>
    </Page>
  );
}

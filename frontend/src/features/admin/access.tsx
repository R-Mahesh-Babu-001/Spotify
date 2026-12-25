import { Link, Outlet } from 'react-router';
import { EmptyState } from '@/components/ui/empty-state';
import { Shield } from '@/components/ui/icons';
import { type User, useSession } from '@/lib/api/session';

export type Role = User['role'];
const ranks: Record<Role, number> = { user: 0, viewer: 1, editor: 2, owner: 3 };

export const roleNames: Record<Role, string> = {
  user: 'Listener',
  viewer: 'Viewer',
  editor: 'Editor',
  owner: 'Owner',
};

export function allows(role: Role | undefined, needed: Role): boolean {
  return role !== undefined && ranks[role] >= ranks[needed];
}

/** Hides what the server would refuse. The server checks every request itself. */
export function useCan(needed: Role): boolean {
  return allows(
    useSession((state) => state.user?.role),
    needed,
  );
}

export function RequireRole({ needs }: { needs: Role }) {
  if (useCan(needs)) return <Outlet />;
  return (
    <div className="mx-auto max-w-xl p-4 pt-16">
      <h1 className="sr-only">No access</h1>
      <EmptyState
        icon={Shield}
        title="You can’t open this page"
        message={
          needs === 'owner'
            ? 'Only owners can use it.'
            : 'It is for the team of this app. An owner can give you access.'
        }
        action={
          <Link to="/" className="inline-flex min-h-touch items-center text-label-lg text-accent over:underline">
            Go to Home
          </Link>
        }
      />
    </div>
  );
}

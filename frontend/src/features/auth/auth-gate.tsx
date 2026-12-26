import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Clock, LoaderCircle } from '@/components/ui/icons';
import { useDownloads } from '@/features/downloads/manager';
import { useAppConfig } from '@/features/shell/app-config';
import { lastUserId, refreshSession, useSession } from '@/lib/api/session';
import { useOnline } from '@/hooks/use-online';

function useSessionCheck() {
  const status = useSession((state) => state.status);
  useEffect(() => {
    if (status === 'checking') void refreshSession();
  }, [status]);
  useEffect(() => {
    if (status !== 'unreachable') return;
    // Logs in again by itself when the connection is back.
    const again = () => {
      if (document.visibilityState === 'visible') void refreshSession();
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [status]);
  return status;
}

/** Without the logo: it would look like a second splash screen. */
function Waiting({ loading = false }: { loading?: boolean }) {
  const online = useOnline();
  const status = useSession((state) => state.status);
  const { name, maintenance } = useAppConfig();
  const again = () => {
    useSession.setState({ status: 'checking' });
  };
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      {status === 'unreachable' && !loading ? (
        maintenance ? (
          <EmptyState
            icon={Clock}
            title={`${name} is being updated`}
            message="It will be back soon. You stay logged in."
            action={
              <Button variant="secondary" onClick={again}>
                Try again
              </Button>
            }
          />
        ) : (
          <ErrorState
            title={online ? `${name} isn’t answering` : 'You’re offline'}
            message={
              lastUserId()
                ? 'You have no downloads on this device. The app continues when the connection is back.'
                : 'Check your connection, then try again.'
            }
            onRetry={again}
          />
        )
      ) : (
        <div role="status" aria-label="Loading">
          <LoaderCircle className="size-6 animate-spin text-muted" />
        </div>
      )}
    </main>
  );
}

/** Nobody was logged in on this device, so without the server there is only the login page to show. */
const isStranger = (status: string, maintenance: boolean) =>
  status === 'unreachable' && !maintenance && lastUserId() === null;

/** These need nothing from the server. */
const OFFLINE_PAGES = ['/downloads', '/now-playing'];

/** Pages for people who are logged in. Others go to the login page and come back afterwards. */
export function RequireLogin() {
  const status = useSessionCheck();
  const { pathname, search } = useLocation();
  const { maintenance } = useAppConfig();
  const loading = useDownloads(({ ready }) => !ready && lastUserId() !== null);
  const hasDownloads = useDownloads(({ items }) => Object.keys(items).length > 0);
  if (status === 'in') return <Outlet />;
  if (status === 'unreachable' && hasDownloads) {
    return OFFLINE_PAGES.includes(pathname) ? <Outlet /> : <Navigate to="/downloads" replace />;
  }
  if (status === 'unreachable' && loading) return <Waiting loading />;
  if (status === 'out' || isStranger(status, maintenance)) {
    const from = pathname + search;
    return <Navigate to={from === '/' ? '/login' : `/login?next=${encodeURIComponent(from)}`} replace />;
  }
  return <Waiting />;
}

/** Login and signup. Whoever is already logged in goes on. */
export function RequireLogout() {
  const status = useSessionCheck();
  const { maintenance } = useAppConfig();
  const { pathname, search } = useLocation();
  const next = new URLSearchParams(search).get('next');
  const home = pathname === '/login/admin' ? '/admin' : '/';
  if (status === 'out' || isStranger(status, maintenance)) return <Outlet />;
  // Only paths inside the app: "//evil.example" would leave it.
  if (status === 'in') return <Navigate to={next && /^\/(?![/\\])/.test(next) ? next : home} replace />;
  return <Waiting />;
}

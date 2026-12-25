import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Clock, Equalizer } from '@/components/ui/icons';
import { useAppConfig } from '@/features/shell/app-config';
import { refreshSession, useSession } from '@/lib/api/session';

function useSessionCheck() {
  const status = useSession((state) => state.status);
  useEffect(() => {
    if (status === 'checking') void refreshSession();
  }, [status]);
  return status;
}

function Splash() {
  const status = useSession((state) => state.status);
  const { name, maintenance } = useAppConfig();
  const again = () => {
    useSession.setState({ status: 'checking' });
  };
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      {status === 'unreachable' ? (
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
            title={`${name} isn’t answering`}
            message="Check your connection. You are still logged in on this device."
            onRetry={again}
          />
        )
      ) : (
        <div role="status" aria-label="Loading">
          <Equalizer className="size-12 animate-pulse text-accent" />
        </div>
      )}
    </main>
  );
}

/** Pages for people who are logged in. Others go to the login page and come back afterwards. */
export function RequireLogin() {
  const status = useSessionCheck();
  const { pathname, search } = useLocation();
  if (status === 'in') return <Outlet />;
  if (status === 'out') {
    const from = pathname + search;
    return <Navigate to={from === '/' ? '/login' : `/login?next=${encodeURIComponent(from)}`} replace />;
  }
  return <Splash />;
}

/** Login and signup. Whoever is already logged in goes on. */
export function RequireLogout() {
  const status = useSessionCheck();
  const next = new URLSearchParams(useLocation().search).get('next');
  if (status === 'out') return <Outlet />;
  // Only paths inside the app: "//evil.example" would leave it.
  if (status === 'in') return <Navigate to={next && /^\/(?![/\\])/.test(next) ? next : '/'} replace />;
  return <Splash />;
}

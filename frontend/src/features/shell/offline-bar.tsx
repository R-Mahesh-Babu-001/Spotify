import { Link, useLocation } from 'react-router';
import { WifiOff } from '@/components/ui/icons';
import { useOnline } from '@/hooks/use-online';
import { refreshSession, useSession } from '@/lib/api/session';
import { useAppConfig } from './app-config';

const link = 'inline-flex min-h-touch items-center font-semibold underline underline-offset-4';

/** Says at the top of every page that only downloads work now. */
export function OfflineBar() {
  const online = useOnline();
  const unreachable = useSession((state) => state.status === 'unreachable');
  const { name } = useAppConfig();
  const here = useLocation().pathname === '/downloads';
  const shown = !online || unreachable;
  return (
    <div role="status">
      {shown && (
        <p className="flex min-h-touch flex-wrap items-center justify-center gap-x-2 bg-highest px-4 pt-[env(safe-area-inset-top)] text-body-sm">
          <WifiOff className="size-5 shrink-0" />
          {online ? `${name} isn’t answering.` : 'You’re offline.'} Your downloads still play.
          {!here && (
            <Link to="/downloads" className={link}>
              Open downloads
            </Link>
          )}
          {online && (
            <button type="button" onClick={() => void refreshSession()} className={link}>
              Try again
            </button>
          )}
        </p>
      )}
    </div>
  );
}

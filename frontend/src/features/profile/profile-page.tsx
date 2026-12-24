import { Moon, Sun } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/use-theme';

export function ProfilePage() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="text-2xl font-bold">Profile</h1>
      <section aria-labelledby="look" className="flex items-center justify-between gap-4 rounded-panel bg-surface p-5">
        <div>
          <h2 id="look" className="text-lg font-semibold">Appearance</h2>
          <p className="text-muted">{theme === 'dark' ? 'Dark theme' : 'Light theme'}</p>
        </div>
        <Button variant="secondary" icon={theme === 'dark' ? Sun : Moon} onClick={toggleTheme}>
          Use {theme === 'dark' ? 'light' : 'dark'}
        </Button>
      </section>
      <section aria-labelledby="demo" className="rounded-panel bg-surface p-5">
        <h2 id="demo" className="text-lg font-semibold">Demo library</h2>
        <p className="text-muted">
          The artists and albums are made up, and the music is generated in your browser. Accounts and
          your own music arrive with the server.
        </p>
        <Link to="/status" className="mt-3 inline-flex min-h-touch items-center font-semibold underline underline-offset-4">
          Service status
        </Link>
      </section>
    </div>
  );
}

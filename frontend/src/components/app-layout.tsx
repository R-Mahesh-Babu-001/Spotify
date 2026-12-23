import { Moon, Sun } from 'lucide-react';
import { Link, Outlet } from 'react-router';
import { useTheme } from '@/hooks/use-theme';
import { Button } from './ui/button';

export function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const Icon = theme === 'dark' ? Sun : Moon;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-raised focus:p-3"
      >
        Skip to content
      </a>
      <header className="flex items-center justify-between border-b border-line py-3">
        <Link to="/" className="flex min-h-touch items-center gap-3 font-display text-lg font-bold">
          <img src="/icon.svg" alt="" className="size-8" />
          Lowtide
        </Link>
        <Button
          variant="secondary"
          className="px-0"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <Icon aria-hidden="true" className="size-5" />
        </Button>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 py-10 outline-none">
        <Outlet />
      </main>
    </div>
  );
}

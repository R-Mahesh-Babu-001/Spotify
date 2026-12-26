import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { ArtworkSource } from '@/components/music/types';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';
import { APP_NAME } from '@/lib/app-name';

type AppConfig = {
  name: string;
  logo: ArtworkSource | null;
  allowSignups: boolean;
  maintenance: boolean;
  sendsEmail: boolean;
};
const standard: Omit<AppConfig, 'name'> = {
  logo: null,
  allowSignups: true,
  maintenance: false,
  sendsEmail: true,
};

const NAME_KEY = 'lowtide-app-name';
let name = APP_NAME;
try {
  name = localStorage.getItem(NAME_KEY) ?? APP_NAME;
} catch {
  // Storage is blocked.
}

/** The name outside of components. In a component, use `useAppConfig`. */
export const appName = () => name;

/** Kept on the device, so that the app starts with the right name, also offline. */
function remember(saved: string): void {
  name = saved;
  try {
    if (saved === APP_NAME) localStorage.removeItem(NAME_KEY);
    else localStorage.setItem(NAME_KEY, saved);
  } catch {
    // Asked again the next time.
  }
}

/** What the owner chose in the settings. Until it is loaded, or offline: the last name, and the standard. */
export function useAppConfig(): AppConfig {
  const { data } = useQuery({
    queryKey: ['app-config'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AppConfig> => {
      const config = await unwrap(api.GET('/api/v1/app-config'));
      remember(config.app_name);
      return {
        name: config.app_name,
        logo: toArtwork(config.logo),
        allowSignups: config.allow_signups,
        maintenance: config.maintenance_mode,
        sendsEmail: config.sends_email,
      };
    },
  });
  return data ?? { ...standard, name };
}

/** Render once: keeps the browser tab, and the name iPhones suggest for the Home Screen, the same as the name. */
export function AppTitle() {
  const { name } = useAppConfig();
  useEffect(() => {
    document.title = name;
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', name);
  }, [name]);
  return null;
}

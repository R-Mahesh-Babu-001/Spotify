import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { ArtworkSource } from '@/components/music/types';
import { api, unwrap } from '@/lib/api/client';
import { toArtwork } from '@/lib/api/mappers';

type AppConfig = {
  name: string;
  logo: ArtworkSource | null;
  allowSignups: boolean;
  maintenance: boolean;
};
const standard: AppConfig = {
  name: 'Lowtide',
  logo: null,
  allowSignups: true,
  maintenance: false,
};

/** What the owner chose in the settings. Until it is loaded, or offline: the standard. */
export function useAppConfig(): AppConfig {
  const { data } = useQuery({
    queryKey: ['app-config'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AppConfig> => {
      const config = await unwrap(api.GET('/api/v1/app-config'));
      return {
        name: config.app_name,
        logo: toArtwork(config.logo),
        allowSignups: config.allow_signups,
        maintenance: config.maintenance_mode,
      };
    },
  });
  return data ?? standard;
}

/** Render once: keeps the title of the browser tab the same as the name. */
export function AppTitle() {
  const { name } = useAppConfig();
  useEffect(() => {
    document.title = name;
  }, [name]);
  return null;
}

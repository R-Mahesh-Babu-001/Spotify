import { Artwork } from '@/components/music/artwork';
import { Equalizer } from '@/components/ui/icons';
import { useAppConfig } from './app-config';

/** The sign of the app, or the logo an owner uploaded. */
export function BrandMark({ large = false }: { large?: boolean }) {
  const { logo } = useAppConfig();
  if (logo) return <Artwork artwork={logo} sizes="40px" priority className={large ? 'size-8' : 'size-6'} />;
  return <Equalizer className="size-6 text-accent" />;
}

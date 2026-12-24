import { AppShell } from '@/features/shell/app-shell';
import { player } from '@/features/player/player-engine';
import { CatalogContext } from '@/lib/catalog';
import { demoCatalog } from './demo-catalog';

player.connect(demoCatalog.trackDetails);

/** The listener app on the fictional catalog. Replaced by the real API client later. */
export function DemoApp() {
  return (
    <CatalogContext value={demoCatalog}>
      <AppShell />
    </CatalogContext>
  );
}

import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useState } from 'react';
import { Artwork } from '@/components/music/artwork';
import { tintStyle } from '@/components/music/tint';
import { IconButton } from '@/components/ui/icon-button';
import { NowPlaying } from './now-playing';
import { PlayPauseButton } from './player-parts';
import { selectTrack, usePlayerStore } from './player-store';

const STORAGE_KEY = 'lowtide-desk-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/** The player column on wide screens. */
export function Desk() {
  const track = usePlayerStore(selectTrack);
  const [collapsed, setCollapsed] = useState(readCollapsed);

  function toggle() {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(STORAGE_KEY, String(!collapsed));
    } catch {
      // Storage is blocked: the choice lasts for this visit.
    }
  }

  return (
    <aside
      aria-label="The Desk"
      style={tintStyle(track?.artwork?.tint)}
      className={`sticky top-0 h-dvh shrink-0 overflow-x-hidden overflow-y-auto bg-surface bg-tint-fade transition-[width] ${collapsed ? 'w-18' : 'w-90'}`}
    >
      <div className={`flex h-16 items-center ${collapsed ? 'justify-center' : 'justify-between pr-2 pl-4'}`}>
        {!collapsed && <p className="font-display font-bold">The Desk</p>}
        <IconButton
          icon={collapsed ? PanelRightOpen : PanelRightClose}
          label={collapsed ? 'Open the Desk' : 'Collapse the Desk'}
          onClick={toggle}
        />
      </div>
      {!track ? (
        !collapsed && <p className="px-4 text-muted">Play something and it will show up here.</p>
      ) : collapsed ? (
        <div className="flex flex-col items-center gap-4 px-3">
          <Artwork artwork={track.artwork} alt={track.title} sizes="48px" className="w-full" />
          <PlayPauseButton />
        </div>
      ) : (
        <div className="px-4 pb-6">
          <NowPlaying track={track} />
        </div>
      )}
    </aside>
  );
}

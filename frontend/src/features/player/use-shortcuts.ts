import { useEffect } from 'react';
import { player } from './player-engine';
import { usePlayerStore } from './player-store';

const SEEK_MS = 5_000;

export const shortcuts = [
  ['Space', 'Play or pause'],
  ['← →', 'Back or forward 5 seconds'],
  ['M', 'Mute'],
  ['/', 'Search'],
  ['?', 'Show this list'],
] as const;

type Handlers = { onSearch: () => void; onHelp: () => void };

/** App-wide keys. They do nothing while typing or while a dialog or menu is open. */
export function useShortcuts({ onSearch, onHelp }: Handlers): void {
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu]')) return;
      const { positionMs } = usePlayerStore.getState();
      switch (event.key) {
        case ' ':
          // Space must still press a focused button or link.
          if (target?.closest('button, a, [role=tab]')) return;
          player.toggle();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          if (target?.closest('[role=tab], [role=slider]')) return;
          player.seek(positionMs + (event.key === 'ArrowLeft' ? -SEEK_MS : SEEK_MS));
          break;
        case 'm':
        case 'M':
          player.toggleMute();
          break;
        case '/':
          onSearch();
          break;
        case '?':
          onHelp();
          break;
        default:
          return;
      }
      event.preventDefault();
    }
    window.addEventListener('keydown', handle);
    return () => {
      window.removeEventListener('keydown', handle);
    };
  }, [onSearch, onHelp]);
}

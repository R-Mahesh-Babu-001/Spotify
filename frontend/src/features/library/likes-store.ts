import { create } from 'zustand';

type LikesState = { ids: ReadonlySet<string>; toggle: (trackId: string) => void };

/** Kept for this visit only, until the library API exists. */
export const useLikes = create<LikesState>()((set) => ({
  ids: new Set(),
  toggle: (trackId) => {
    set((state) => {
      const ids = new Set(state.ids);
      if (!ids.delete(trackId)) ids.add(trackId);
      return { ids };
    });
  },
}));

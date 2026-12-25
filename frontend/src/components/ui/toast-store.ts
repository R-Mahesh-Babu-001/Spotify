import { create } from 'zustand';

export type ToastInput = {
  message: string;
  tone?: 'default' | 'error';
  /** For example Undo. Running it also closes the toast. */
  action?: { label: string; onClick: () => void };
  /** Stays until it is used or closed. */
  lasting?: boolean;
};

export type ToastItem = ToastInput & { id: number };

type ToastState = {
  toasts: ToastItem[];
  /** The mounted regions. The last one shows the messages. */
  regions: string[];
  /** Returns a function that removes the region again. */
  addRegion: (id: string) => () => void;
  show: (toast: ToastInput) => number;
  dismiss: (id: number) => void;
};

const MAX_VISIBLE = 3;
let nextId = 1;

export const useToastStore = create<ToastState>()((set) => ({
  toasts: [],
  regions: [],
  addRegion: (id) => {
    set((state) => ({ regions: [...state.regions, id] }));
    return () => {
      set((state) => ({ regions: state.regions.filter((region) => region !== id) }));
    };
  },
  show: (toast) => {
    const id = nextId++;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }].slice(-MAX_VISIBLE) }));
    return id;
  },
  dismiss: (id) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },
}));

/** Messages about the app itself stay. The others belong to whoever caused them, and can have an Undo. */
export function clearToasts(): void {
  useToastStore.setState((state) => ({ toasts: state.toasts.filter(({ lasting }) => lasting) }));
}

/** Shows a short message from anywhere, including outside React. */
export function showToast(toast: ToastInput): number {
  return useToastStore.getState().show(toast);
}

// Presses made before the tool is ready. Until the site data and the map's first frame have both arrived the
// plot buttons say why they wait, and the last press made meanwhile is carried out as soon as both are in.

import { create } from 'zustand';

export interface Readiness {
  site: boolean;
  map: boolean;
}

/** Why the plot buttons wait, in words, or null when ready. */
export function waitReason(r: Readiness): string | null {
  if (!r.site) return 'Loading the site data';
  if (!r.map) return 'Loading the map';
  return null;
}

interface PendingState extends Readiness {
  queued: (() => void) | null;
  /** Runs `action` now when ready, else keeps it (replacing an earlier one) for when loading ends. */
  press(action: () => void): void;
  setReady(part: keyof Readiness): void;
}

export const usePending = create<PendingState>()((set, get) => ({
  site: false,
  map: false,
  queued: null,
  press: (action) => {
    if (waitReason(get()) === null) action();
    else set({ queued: action });
  },
  setReady: (part) => {
    if (get()[part]) return;
    set({ [part]: true } as Partial<PendingState>);
    const { queued } = get();
    if (queued && waitReason(get()) === null) {
      set({ queued: null });
      queued();
    }
  },
}));

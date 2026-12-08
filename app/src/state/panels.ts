// Which side panels are folded away, remembered on this device.

import { create } from 'zustand';

const KEY = 'plot-panels';

export interface PanelsState {
  leftFolded: boolean;
  rightFolded: boolean;
  setFolded(side: 'left' | 'right', folded: boolean): void;
}

function read(): { leftFolded: boolean; rightFolded: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PanelsState>;
    return { leftFolded: v.leftFolded === true, rightFolded: v.rightFolded === true };
  } catch {
    return { leftFolded: false, rightFolded: false };
  }
}

export const usePanels = create<PanelsState>()((set, get) => ({
  ...read(),
  setFolded: (side, folded) => {
    set(side === 'left' ? { leftFolded: folded } : { rightFolded: folded });
    try {
      const { leftFolded, rightFolded } = get();
      localStorage.setItem(KEY, JSON.stringify({ leftFolded, rightFolded }));
    } catch {
      // Storage may be off: the choice then lasts for this visit only.
    }
  },
}));

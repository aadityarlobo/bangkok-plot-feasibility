// What the map camera is doing, for the panels: the zoom decides whether corners may be placed, and
// whether the view has been turned by dragging yet, and whether the first-use orbit tip is over.

import { create } from 'zustand';

/** Below this zoom a click is too coarse to place a plot corner. */
export const DRAW_MIN_ZOOM = 16;
/** Street level: where drawing starts when the map is zoomed out. */
export const DRAW_ZOOM = 17.5;

/** The first-use orbit tip goes after the first drag that turns the view, or after this long, ms. */
export const ORBIT_TIP_MS = 6000;

export const useViewStore = create<{ zoom: number; setZoom(z: number): void; orbitUsed: boolean; setOrbitUsed(): void; orbitTipDone: boolean; endOrbitTip(): void }>()((set) => ({
  zoom: 14.6,
  setZoom: (zoom) => set({ zoom }),
  /** True once the view has been turned by dragging, this session: the drag hint then stays away. */
  orbitUsed: false,
  setOrbitUsed: () => set({ orbitUsed: true, orbitTipDone: true }),
  /** True once the orbit tip was shown for ORBIT_TIP_MS or the view was turned: it stays away. */
  orbitTipDone: false,
  endOrbitTip: () => set({ orbitTipDone: true }),
}));

// What the map camera is doing, for the panels: the zoom decides whether corners may be placed, and
// whether the view has been turned by dragging yet.

import { create } from 'zustand';

/** Below this zoom a click is too coarse to place a plot corner. */
export const DRAW_MIN_ZOOM = 16;
/** Street level: where drawing starts when the map is zoomed out. */
export const DRAW_ZOOM = 17.5;

export const useViewStore = create<{ zoom: number; setZoom(z: number): void; orbitUsed: boolean; setOrbitUsed(): void }>()((set) => ({
  zoom: 14.6,
  setZoom: (zoom) => set({ zoom }),
  /** True once the view has been turned by dragging, this session: the drag hint then stays away. */
  orbitUsed: false,
  setOrbitUsed: () => set({ orbitUsed: true }),
}));

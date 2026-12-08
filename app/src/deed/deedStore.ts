// The "From a deed" flow: choose a paper, read it, review and correct the outline and the area, then place
// the plot on the map. Transient: none of this is part of the case, the link or undo; the paper's picture
// lives only in this page's memory and is let go when the reading is closed. Placing hands the outline to
// the case store as an ordinary plot (useCaseStore.makeDeedPlot).

import { create } from 'zustand';
import type { XY } from '../data/geo';
import { useCaseStore } from '../state/store';
import { DeedReadError, messageFor, readDeed, type DeedReading } from './client';
import { outlineProblem, paperToMetres, type DeedShape } from './geometry';

export type DeedPhase = 'idle' | 'reading' | 'review' | 'placing';

/** One step of the turn buttons, degrees. */
export const TURN_STEP_DEG = 15;

export interface DeedState {
  phase: DeedPhase;
  reading: DeedReading | null;
  /** The outline as corrected in the review, paper units. */
  corners: XY[];
  /** Index of the corner where the road edge starts, or null. */
  roadEdge: number | null;
  /** Printed edge lengths while they still match the corners; dropped once corners are added or removed. */
  edgeLengthsM: number[] | null;
  /** The deed area in sq m as confirmed in the review. */
  area: number | null;
  selected: number | null;
  /** The user's turn while placing, degrees clockwise. */
  turnDeg: number;
  /** The plot in metres, north up, made when placing starts. Kept after placing for "Place again". */
  shape: DeedShape | null;
  error: string | null;

  read(file: File): Promise<void>;
  cancelReading(): void;
  /** Closes the reading and lets the picture go. */
  close(): void;
  moveCorner(i: number, p: XY): void;
  addCorner(): void;
  removeCorner(i: number): void;
  setRoadEdge(i: number | null): void;
  select(i: number | null): void;
  setArea(sqm: number | null): void;
  /** Starts placing the reviewed outline on the map. */
  place(): void;
  /** Places the last deed plot again. */
  placeAgain(): void;
  turn(deg: number): void;
  /** The plot is about to go on the map (call before makeDeedPlot). */
  placed(): void;
  dismissError(): void;
}

let controller: AbortController | null = null;

const freePaper = (r: DeedReading | null) => {
  if (r?.paper.kind === 'picture') URL.revokeObjectURL(r.paper.url);
};

/** The road edge index after inserting a corner after corner `at`: an edge split keeps its first half. */
export function roadAfterInsert(road: number | null, at: number): number | null {
  return road === null ? null : road > at ? road + 1 : road;
}

/** The road edge index after removing corner `at` from `n` corners: the two edges at it become one. */
export function roadAfterRemove(road: number | null, at: number, n: number): number | null {
  if (road === null) return null;
  const prev = (at - 1 + n) % n;
  const m = n - 1;
  if (road === at || road === prev) return ((at === 0 ? m - 1 : at - 1) + m) % m;
  return road > at ? road - 1 : road;
}

export const useDeedStore = create<DeedState>()((set, get) => ({
  phase: 'idle',
  reading: null,
  corners: [],
  roadEdge: null,
  edgeLengthsM: null,
  area: null,
  selected: null,
  turnDeg: 0,
  shape: null,
  error: null,

  read: async (file) => {
    controller?.abort();
    const ctl = new AbortController();
    controller = ctl;
    freePaper(get().reading);
    set({ phase: 'reading', reading: null, error: null, selected: null });
    try {
      const r = await readDeed(file, ctl.signal);
      if (controller !== ctl) return freePaper(r);
      controller = null;
      set({ phase: 'review', reading: r, corners: r.corners, roadEdge: r.roadEdge, edgeLengthsM: r.edgeLengthsM, area: r.area?.sqm ?? null, selected: null, turnDeg: 0 });
    } catch (e) {
      if (controller !== ctl) return;
      controller = null;
      if (ctl.signal.aborted) return set({ phase: 'idle' });
      set({ phase: 'idle', error: e instanceof DeedReadError ? e.message : messageFor('upstream') });
    }
  },

  cancelReading: () => {
    controller?.abort();
    controller = null;
    set({ phase: 'idle' });
  },

  close: () => {
    controller?.abort();
    controller = null;
    freePaper(get().reading);
    set({ phase: 'idle', reading: null, corners: [], roadEdge: null, edgeLengthsM: null, area: null, selected: null });
  },

  moveCorner: (i, p) => set((s) => ({ corners: s.corners.map((c, j) => (j === i ? p : c)) })),

  addCorner: () => {
    const { corners, selected, roadEdge } = get();
    const n = corners.length;
    if (n < 2) return;
    // A new corner in the middle of the edge after the selected corner (or the longest edge).
    let at = selected;
    if (at === null) {
      let best = -1;
      for (let i = 0; i < n; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % n];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l > best) {
          best = l;
          at = i;
        }
      }
    }
    const i = at as number;
    const a = corners[i];
    const b = corners[(i + 1) % n];
    const next = [...corners.slice(0, i + 1), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as XY, ...corners.slice(i + 1)];
    set({ corners: next, roadEdge: roadAfterInsert(roadEdge, i), edgeLengthsM: null, selected: i + 1 });
  },

  removeCorner: (i) => {
    const { corners, roadEdge } = get();
    if (corners.length <= 3) return;
    set({ corners: corners.filter((_, j) => j !== i), roadEdge: roadAfterRemove(roadEdge, i, corners.length), edgeLengthsM: null, selected: null });
  },

  setRoadEdge: (roadEdge) => set({ roadEdge }),
  select: (selected) => set({ selected }),
  setArea: (sqm) => set({ area: sqm !== null && sqm > 0 ? sqm : null }),

  place: () => {
    const { corners, area, reading, roadEdge } = get();
    if (!reading || area === null || outlineProblem(corners)) return;
    const shape = paperToMetres(corners, area, reading.northTurnDeg, roadEdge);
    if (!shape) return;
    set({ phase: 'placing', shape, turnDeg: 0, selected: null });
    useCaseStore.getState().startDrawing('deed');
  },

  placeAgain: () => {
    if (!get().shape || get().area === null) return;
    set({ phase: 'placing', turnDeg: 0 });
    useCaseStore.getState().startDrawing('deed');
  },

  turn: (deg) => set((s) => ({ turnDeg: (((s.turnDeg + deg + 180) % 360) + 360) % 360 - 180 })),

  placed: () => {
    // The plot is on the map: the paper is no longer needed. The shape and area stay for "Place again".
    freePaper(get().reading);
    set({ phase: 'idle', reading: null, selected: null });
  },
  dismissError: () => set({ error: null }),
}));

// Leaving placing another way (Escape, Cancel, another way chosen): back to the review while a reading is open.
useCaseStore.subscribe((s, prev) => {
  const d = useDeedStore.getState();
  if (d.phase !== 'placing') return;
  if (prev.drawing && prev.drawWay === 'deed' && (!s.drawing || s.drawWay !== 'deed')) useDeedStore.setState({ phase: d.reading ? 'review' : 'idle' });
});

// For the headless checks only.
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__deedStore = useDeedStore;

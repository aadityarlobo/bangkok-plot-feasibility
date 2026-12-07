// The one store: the case inputs, the outline being drawn, selection, view options and undo/redo
// for plot edits. Later slices read `inputs` (with `site`) through resolveCase in src/data/resolve.

import { create } from 'zustand';
import { DEFAULT_INPUTS, type CaseInputs, type Corner, type EdgeInput, type EdgeKind, type LngLat, type SiteData } from '../types';
import { resolveEdges, UNTOUCHED } from '../data/resolve';
import { insertCorner as splitEdge, mergeCloseCorners, moveCorner, nearNeighbour, newCornerId, removeCorner as mergeAt, snapToLinkGrid } from './plotEdits';
import { readThemePreference, saveThemePreference, type ThemePreference } from './theme';
import { drawState } from './drawCheck';
import { DRAW_MIN_ZOOM } from './view';

export type Dimension = '2d' | '3d';

/** The settings that are not part of the outline: everything in CaseInputs except plot, edges and widths. */
export type CaseSettings = Omit<CaseInputs, 'plot' | 'edges' | 'roadWidths' | 'plannedWidths'>;

interface Snapshot {
  plot: Corner[];
  edges: Record<string, EdgeInput>;
  roadWidths: Record<string, number>;
  plannedWidths: Record<string, number>;
  draft: Corner[];
  drawing: boolean;
}

export interface CaseState {
  site: SiteData | null;
  inputs: CaseInputs;
  /** Corners placed while drawing, before the outline is closed. */
  draft: Corner[];
  drawing: boolean;
  /** True while a corner is being dragged; the camera never refits then. */
  dragging: boolean;
  selectedCorner: string | null;
  /** Start corner id of the selected edge. */
  selectedEdge: string | null;
  dimension: Dimension;
  theme: ThemePreference;
  /** Shown when a link could not be used as it was. */
  linkNote: string | null;
  /** Increments when the camera should fit the plot once (plot closed, example or link loaded). */
  fitRequest: number;
  /** Increments when a new plot arrives (drawn and closed, example or link loaded): the results start afresh. */
  plotSerial: number;
  past: Snapshot[];
  future: Snapshot[];

  setSite(site: SiteData): void;
  startDrawing(): void;
  cancelDrawing(): void;
  addCorner(at: LngLat): void;
  finishDrawing(): void;
  beginDrag(id: string): void;
  dragCorner(id: string, at: LngLat): void;
  endDrag(id: string): void;
  nudgeCorner(id: string, at: LngLat): void;
  insertCorner(afterId: string, at: LngLat): void;
  removeCorner(id: string): void;
  clearPlot(): void;
  selectCorner(id: string | null): void;
  selectEdge(id: string | null): void;
  setEdgeKind(cornerId: string, kind: EdgeKind): void;
  setRoadWidth(roadKey: string, width: number | null): void;
  /** Planned width for a road; null returns to the plan's own value, 0 means no widening. */
  setPlannedWidth(roadKey: string, width: number | null): void;
  setWaterWidth(cornerId: string, width: number | null): void;
  setSetting<K extends keyof CaseSettings>(key: K, value: CaseSettings[K]): void;
  /** Replaces the whole case (example plot, opened link) and fits the camera to it. */
  loadCase(inputs: CaseInputs, note?: string | null): void;
  setDimension(d: Dimension): void;
  setTheme(t: ThemePreference): void;
  dismissLinkNote(): void;
  undo(): void;
  redo(): void;
}

const HISTORY_LIMIT = 200;
/** Repeated edits with the same tag inside this window are one undo step (typing, nudging). */
const COALESCE_MS = 1200;

export const useCaseStore = create<CaseState>()((set, get) => {
  let lastTag: string | null = null;
  let lastAt = 0;

  const snapshot = (): Snapshot => {
    const s = get();
    const { plot, edges, roadWidths, plannedWidths } = s.inputs;
    return { plot, edges, roadWidths, plannedWidths, draft: s.draft, drawing: s.drawing };
  };

  /** Saves the current state for undo before an edit. */
  const record = (tag: string | null = null) => {
    const now = Date.now();
    if (tag !== null && tag === lastTag && now - lastAt < COALESCE_MS) {
      lastAt = now;
      return;
    }
    lastTag = tag;
    lastAt = now;
    set((s) => ({ past: [...s.past.slice(-(HISTORY_LIMIT - 1)), snapshot()], future: [] }));
  };

  const restore = (snap: Snapshot) => {
    lastTag = null;
    set((s) => ({
      inputs: { ...s.inputs, plot: snap.plot, edges: snap.edges, roadWidths: snap.roadWidths, plannedWidths: snap.plannedWidths },
      draft: snap.draft,
      drawing: snap.drawing,
      dragging: false,
    }));
  };

  const patchInputs = (patch: Partial<CaseInputs>) => set((s) => ({ inputs: { ...s.inputs, ...patch } }));

  const details = () => {
    const { site, inputs } = get();
    return site ? resolveEdges(inputs, site) : [];
  };

  const setEdge = (cornerId: string, edge: EdgeInput) => patchInputs({ edges: { ...get().inputs.edges, [cornerId]: edge } });

  return {
    site: null,
    inputs: DEFAULT_INPUTS,
    draft: [],
    drawing: false,
    dragging: false,
    selectedCorner: null,
    selectedEdge: null,
    dimension: '3d',
    theme: readThemePreference(),
    linkNote: null,
    fitRequest: 0,
    plotSerial: 0,
    past: [],
    future: [],

    setSite: (site) => set({ site }),

    startDrawing: () => {
      record();
      set((s) => ({ drawing: true, draft: [], inputs: { ...s.inputs, plot: [], edges: {} }, selectedCorner: null, selectedEdge: null }));
    },

    cancelDrawing: () => {
      if (!get().drawing) return;
      record();
      set({ drawing: false, draft: [], selectedCorner: null });
    },

    addCorner: (at) => {
      if (!get().drawing) return;
      record();
      set((s) => ({ draft: [...s.draft, { id: newCornerId(), at: snapToLinkGrid(at) }] }));
    },

    finishDrawing: () => {
      const { draft, drawing, site } = get();
      if (!drawing || draft.length < 3) return;
      // Enter and the first corner close the outline only when Finish would be allowed.
      if (drawState(draft.map((c) => c.at), DRAW_MIN_ZOOM, site?.zone ?? null).blocked !== null) return;
      record();
      set((s) => ({
        drawing: false,
        draft: [],
        inputs: { ...s.inputs, plot: draft, edges: {} },
        selectedCorner: null,
        fitRequest: s.fitRequest + 1,
        plotSerial: s.plotSerial + 1,
      }));
    },

    beginDrag: (id) => {
      record();
      set({ dragging: true, selectedCorner: id });
    },

    dragCorner: (id, at) => {
      const s = get();
      if (s.drawing) set({ draft: moveCorner(s.draft, id, at) });
      else patchInputs({ plot: moveCorner(s.inputs.plot, id, at) });
    },

    endDrag: (id) => {
      const s = get();
      set({ dragging: false });
      if (s.drawing) {
        if (nearNeighbour(s.draft, id, false)) set({ draft: s.draft.filter((c) => c.id !== id), selectedCorner: null });
        return;
      }
      if (nearNeighbour(s.inputs.plot, id, true)) {
        patchInputs(mergeAt(s.inputs, id, details()));
        set({ selectedCorner: null });
      }
    },

    nudgeCorner: (id, at) => {
      record(`nudge:${id}`);
      get().dragCorner(id, at);
    },

    insertCorner: (afterId, at) => {
      record();
      const { parts, id } = splitEdge(get().inputs, afterId, at);
      patchInputs(parts);
      set({ selectedCorner: id, selectedEdge: null });
    },

    removeCorner: (id) => {
      const s = get();
      if (s.drawing) {
        record();
        set({ draft: s.draft.filter((c) => c.id !== id), selectedCorner: null });
        return;
      }
      if (s.inputs.plot.length <= 3) return;
      record();
      patchInputs(mergeAt(s.inputs, id, details()));
      set({ selectedCorner: null });
    },

    clearPlot: () => {
      record();
      set((s) => ({
        inputs: { ...s.inputs, plot: [], edges: {}, roadWidths: {}, plannedWidths: {} },
        draft: [],
        drawing: false,
        selectedCorner: null,
        selectedEdge: null,
      }));
    },

    selectCorner: (id) => set({ selectedCorner: id, selectedEdge: null }),
    selectEdge: (id) => set({ selectedEdge: id, selectedCorner: null }),

    setEdgeKind: (cornerId, kind) => {
      const prev = get().inputs.edges[cornerId];
      // The choice already in use: no undo step, no new evaluation.
      if (kind === (prev?.touched ? prev.kind : 'auto')) return;
      record();
      if (kind === 'auto') return setEdge(cornerId, UNTOUCHED);
      if (kind === 'neighbour') return setEdge(cornerId, { kind, touched: true });
      if (kind === 'waterway') {
        const edge: EdgeInput = { kind, touched: true };
        if (prev?.waterWidth !== undefined) edge.waterWidth = prev.waterWidth;
        return setEdge(cornerId, edge);
      }
      // A road: record the road it resolves to now, so later drags keep facing the same road.
      setEdge(cornerId, { kind: 'road', touched: true });
      const d = details().find((e) => e.cornerId === cornerId);
      setEdge(cornerId, { kind: 'road', touched: true, roadKey: d?.roadKey ?? null });
    },

    setRoadWidth: (roadKey, width) => {
      record(`width:${roadKey}`);
      const roadWidths = { ...get().inputs.roadWidths };
      // Back at the register's own value (say after stepping up and down again): use the register.
      const register = details().find((d) => d.roadKey === roadKey)?.registerWidth ?? null;
      if (width === null || (register !== null && Math.abs(width - register) < 1e-9)) delete roadWidths[roadKey];
      else roadWidths[roadKey] = width;
      patchInputs({ roadWidths });
    },

    setPlannedWidth: (roadKey, width) => {
      record(`planned:${roadKey}`);
      const plannedWidths = { ...get().inputs.plannedWidths };
      if (width === null) delete plannedWidths[roadKey];
      else plannedWidths[roadKey] = width;
      patchInputs({ plannedWidths });
    },

    setWaterWidth: (cornerId, width) => {
      record(`water:${cornerId}`);
      const prev = get().inputs.edges[cornerId] ?? UNTOUCHED;
      const edge: EdgeInput = { kind: 'waterway', touched: true, roadKey: prev.roadKey ?? null };
      if (width !== null) edge.waterWidth = width;
      setEdge(cornerId, edge);
    },

    setSetting: (key, value) => patchInputs({ [key]: value }),

    loadCase: (given, note = null) => {
      record();
      // Every corner on the link grid, whatever the caller passed (see snapToLinkGrid).
      const loaded = { ...given, plot: given.plot.map((c) => ({ id: c.id, at: snapToLinkGrid(c.at) })) };
      // A link can carry corners closer than the merge distance; merge them now, as a drag would on release.
      const site = get().site;
      const merged = site ? mergeCloseCorners({ plot: loaded.plot, edges: loaded.edges }, (parts) => resolveEdges({ ...loaded, ...parts }, site)) : null;
      const inputs = merged && merged.plot !== loaded.plot ? { ...loaded, ...merged } : loaded;
      set((s) => ({
        inputs,
        draft: [],
        drawing: false,
        dragging: false,
        selectedCorner: null,
        selectedEdge: null,
        linkNote: note,
        fitRequest: s.fitRequest + 1,
        plotSerial: s.plotSerial + 1,
      }));
    },

    setDimension: (dimension) => set({ dimension }),

    setTheme: (theme) => {
      saveThemePreference(theme);
      set({ theme });
    },

    dismissLinkNote: () => set({ linkNote: null }),

    undo: () => {
      const { past } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      const now = snapshot();
      set((s) => ({ past: s.past.slice(0, -1), future: [...s.future, now] }));
      restore(prev);
    },

    redo: () => {
      const { future } = get();
      const next = future[future.length - 1];
      if (!next) return;
      const now = snapshot();
      set((s) => ({ future: s.future.slice(0, -1), past: [...s.past, now] }));
      restore(next);
    },
  };
});

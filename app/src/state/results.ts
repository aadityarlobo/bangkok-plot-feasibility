// What the engine last said, and what the user picked in the results: design, track, rule family,
// a push, compare, and which dialog is open. Written by the engine bridge (src/ui/useEngine.ts);
// read by the results panel and the map. The case inputs live in ./store.

import { create } from 'zustand';
import type { CaseInputs } from '../types';
import type { Design, DesignId, EngineResult, Problem, PushRequest, TrackId } from '../engine';
import type { RuleFamily } from '../rules';

export type MapShow = 'both' | 'space' | 'design';
export type Dialog = 'sources' | 'summary' | null;

export interface ResultsState {
  /** The last valid result, kept on screen (greyed when stale) while the input is invalid or updating. */
  result: EngineResult | null;
  /** The inputs `result` was computed from. */
  resultFor: CaseInputs | null;
  /** The last result for a settled outline (not mid-drag, not superseded): what an invalid edit falls back to. */
  committed: EngineResult | null;
  /** Why the current input cannot be evaluated; empty when it can. */
  problems: Problem[];
  /** The shown result does not match the current input (invalid input, or an answer still pending). */
  stale: boolean;
  /** The design on screen. Follows the rule in `withResult` below. */
  selected: DesignId | null;
  /** The design the user picked by hand, or null while the tool chooses. Kept while it is not offered. */
  picked: DesignId | null;
  /** Track whose allowed space is drawn: always the selected design's track. */
  track: TrackId;
  /** Rule family highlighted on the map. */
  family: RuleFamily | null;
  push: PushRequest | null;
  /** The engine's answer to `push`, or null while it is pending or when none is set. */
  pushed: Design | null;
  pushFailed: boolean;
  pushNote: string | null;
  /** Second design shown beside the selected one, or null when compare is off. */
  compare: DesignId | null;
  mapShow: MapShow;
  dialog: Dialog;
  /** A new plot arrived: the first current result for it starts on the default design, not the old pick. */
  fresh: boolean;

  /** `settled`: the result is for the outline as it is now, after any drag was released. */
  applyResult(result: EngineResult, inputs: CaseInputs, current: boolean, settled?: boolean): void;
  /**
   * The current inputs cannot be evaluated. Mid-drag (`keepGreyed`) the last settled result stays, greyed,
   * so the outline being dragged keeps its picture; otherwise no result is shown at all.
   */
  applyProblems(problems: Problem[], keepGreyed?: boolean): void;
  /** No result: drops the result (figures, cards, checklist, floor table, map solids), keeping the problems and the pick. */
  dropResult(): void;
  /** A new plot: forget the picked design, compare and push when its first result comes. */
  startFresh(): void;
  markStale(): void;
  clear(): void;
  /** A pick by hand (a design card, the assistant, Undo of either): it stays while it is offered. */
  selectDesign(id: DesignId): void;
  toggleFamily(f: RuleFamily): void;
  setFamily(f: RuleFamily | null): void;
  setPush(p: PushRequest): void;
  applyPushed(d: Design | null, forPush: PushRequest): void;
  resetPush(note?: string | null): void;
  setCompare(id: DesignId | null): void;
  setMapShow(m: MapShow): void;
  openDialog(d: Dialog): void;
}

/** The design with the most floor area, the first one on a tie. */
function largest(designs: readonly Design[]): Design | null {
  return designs.reduce<Design | null>((best, d) => (best === null || d.floorArea > best.floorArea ? d : best), null);
}

/** The design to show by default: the most floor area of those that pass everything, else of those offered. */
export function defaultDesign(result: EngineResult): Design | null {
  return largest(result.designs.filter((d) => d.available && d.valid)) ?? largest(result.designs.filter((d) => d.available));
}

export const useResultsStore = create<ResultsState>()((set, get) => ({
  result: null,
  resultFor: null,
  committed: null,
  problems: [],
  stale: false,
  selected: null,
  picked: null,
  track: 'tower',
  family: null,
  push: null,
  pushed: null,
  pushFailed: false,
  pushNote: null,
  compare: null,
  mapShow: 'both',
  dialog: null,
  fresh: false,

  applyResult: (result, inputs, current, settled = current) => {
    const s = get();
    // The first current result for a new plot starts on the default design, with compare and push off.
    if (s.fresh && current) set({ ...withResult({ ...s, selected: null, picked: null, compare: null }, result), picked: null, fresh: false, push: null, pushed: null, pushFailed: false, pushNote: null });
    else set(withResult(s, result));
    set({ resultFor: inputs, problems: [], stale: !current, ...(settled ? { committed: result } : {}) });
  },

  // Mid-drag, an invalid outline shows the last settled result, greyed, never a frame the user did not
  // release. Settled, an invalid case shows no result: nothing of an earlier one stays beside "No result".
  applyProblems: (problems, keepGreyed = false) => {
    const s = get();
    if (!keepGreyed) {
      set({ problems });
      get().dropResult();
      return;
    }
    set({ problems, stale: true, ...(s.committed && s.result !== s.committed ? withResult(s, s.committed) : {}) });
  },
  dropResult: () => set({ result: null, resultFor: null, committed: null, stale: false, push: null, pushed: null, pushFailed: false, pushNote: null }),
  startFresh: () => set({ fresh: true }),
  markStale: () => {
    if (!get().stale) set({ stale: true });
  },
  clear: () => set({ result: null, resultFor: null, committed: null, problems: [], stale: false, selected: null, picked: null, family: null, push: null, pushed: null, pushFailed: false, pushNote: null, compare: null }),

  selectDesign: (id) => {
    const s = get();
    const d = s.result?.designs.find((x) => x.id === id);
    if (!d || !d.available) return;
    set({ selected: id, picked: id, track: d.track, push: null, pushed: null, pushFailed: false, pushNote: null, compare: s.compare === id ? null : s.compare });
  },
  toggleFamily: (f) => set((s) => ({ family: s.family === f ? null : f })),
  setFamily: (family) => set({ family }),
  setPush: (push) => set({ push, pushed: null, pushFailed: false, pushNote: null }),
  applyPushed: (d, forPush) => {
    if (get().push !== forPush) return;
    set({ pushed: d, pushFailed: d === null });
  },
  resetPush: (note = null) => set({ push: null, pushed: null, pushFailed: false, pushNote: note }),
  setCompare: (compare) => set({ compare }),
  setMapShow: (mapShow) => set({ mapShow }),
  openDialog: (dialog) => set({ dialog }),
}));

/**
 * The design on screen after a new result. The rule:
 * - While the tool chooses (no pick by hand), the screen shows the default design (`defaultDesign`) of
 *   every result. So when an input change withdraws that design and the tool moves to another, it moves
 *   back once the best design is offered again (a tower refused for a narrow road, then allowed).
 * - A design picked by hand stays on screen for as long as it is offered. While it is not offered the
 *   screen shows the default design, and the pick comes back when the design is offered again.
 * - A new plot (drawn, the example, a share link) forgets the pick: the tool chooses again.
 */
function withResult(s: ResultsState, result: EngineResult): Pick<ResultsState, 'result' | 'selected' | 'track' | 'compare'> {
  const keep = s.picked ? result.designs.find((d) => d.id === s.picked && d.available) : undefined;
  const pick = keep ?? defaultDesign(result);
  const compare = s.compare && s.compare !== pick?.id && result.designs.some((d) => d.id === s.compare && d.available) ? s.compare : null;
  return { result, selected: pick?.id ?? null, track: pick?.track ?? allowedTrack(result), compare };
}

const allowedTrack = (result: EngineResult): TrackId => (result.tracks?.tower.allowed || !result.tracks?.lowrise.allowed ? 'tower' : 'lowrise');

/** The design on screen: the pushed version when a push has an answer, else the engine's own. */
export function shownDesign(s: Pick<ResultsState, 'result' | 'selected' | 'pushed'>): Design | null {
  if (!s.result || !s.selected) return null;
  if (s.pushed && s.pushed.id === s.selected) return s.pushed;
  return s.result.designs.find((d) => d.id === s.selected) ?? null;
}

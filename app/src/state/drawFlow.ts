// What the map's drawing tools are doing right now, for the draw bar: the step of "From the road" and a
// short hint (a refusal reason, or that the road bends). Transient: not part of the case, the link or undo.

import { create } from 'zustand';

export type RoadStep = 'start' | 'frontage' | 'depth';

export interface DrawFlow {
  step: RoadStep;
  /** A plain line under the instruction, or null. */
  hint: string | null;
  /** The hint is a refusal (shown in the failure colour). */
  problem: boolean;
  /** Goes back one step of "From the road"; set by the map's drawing tools. */
  back: () => void;
}

export const useDrawFlow = create<DrawFlow>()(() => ({ step: 'start', hint: null, problem: false, back: () => {} }));

export const HINT = {
  noRoad: 'Start on a road edge.',
  noBuilding: 'No building here. Press inside a building outline.',
  bend: 'The road bends here. The frontage runs straight between the two points.',
  zoom: 'Zoom in to a street first.',
} as const;

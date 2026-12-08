// Which plot handle a press belongs to. Pure, in screen pixels.
//
// While corners are being placed, a placed corner is shown but takes no press (a tap near it places a new
// corner instead), except the first corner once three or more exist: pressing it closes the outline.
// On a finished plot every handle takes presses; where two handles' 44 px areas overlap, the press goes to
// the handle whose centre is nearer.

import type { LngLat } from '../types';
import { makeProjection } from '../data/geo';

/** Half the side of a handle's square press area, px (44 px targets). */
export const HANDLE_HALF_PX = 22;

/** True when the corner at `index` takes presses. */
export function cornerTakesPress(index: number, drawing: boolean, cornerCount: number): boolean {
  if (!drawing) return true;
  return index === 0 && cornerCount >= 3;
}

/**
 * What a press while placing corners does once snapped to `at`: close the outline (it is the first corner,
 * with three or more placed), be ignored (it lands within `mergeM` metres of a placed corner, so it would
 * add a corner on top of one), or add a corner.
 */
export function placeAction(at: LngLat, placed: readonly LngLat[], mergeM: number): 'close' | 'ignore' | 'add' {
  if (!placed.length) return 'add';
  const proj = makeProjection(at);
  const near = placed.findIndex((p) => Math.hypot(...proj.toXY(p)) < mergeM);
  if (near < 0) return 'add';
  return near === 0 && placed.length >= 3 ? 'close' : 'ignore';
}

export interface HandleSpot<K> {
  key: K;
  x: number;
  y: number;
}

/**
 * The handle a press at (x, y) belongs to: of the handles whose square press area holds the point, the one
 * with the nearest centre (the first listed on a tie). Null when none holds it.
 */
export function nearestHandle<K>(x: number, y: number, spots: readonly HandleSpot<K>[], half = HANDLE_HALF_PX): K | null {
  let best: K | null = null;
  let bestD = Infinity;
  for (const s of spots) {
    if (Math.abs(s.x - x) > half || Math.abs(s.y - y) > half) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) {
      bestD = d;
      best = s.key;
    }
  }
  return best;
}

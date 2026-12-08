// Corner by corner: what the pointer snaps to while placing a corner. On top of the survey snaps (snap.ts),
// two strong targets: the first corner, which closes the outline, and after three corners the fourth corner
// that completes the parallelogram. Both pull from farther than any survey snap, so they win near them.
// Pure: distances are worked in metres, with the map's metres per pixel passed in.

import type { LngLat } from '../types';
import { makeProjection } from '../data/geo';
import type { SnapResult } from '../snap/snap';

/** Reach of the first corner (close) and of the suggested fourth corner, px. Survey snaps reach 12 px. */
export const CLOSE_PX = 28;
export const SUGGEST_PX = 32;

export const SNAP_WORDS = { close: 'Close', suggest: 'Fourth corner, parallel sides', free: 'Free point' } as const;

export interface DraftSnap {
  at: LngLat;
  kind: 'close' | 'suggest' | 'snap' | 'free';
  /** Words for the label at the pointer. */
  label: string;
  /** The snap is on a road (drawn in the road colour). */
  road: boolean;
}

/** The corner that completes a parallelogram with three placed corners A, B, C: A + C - B. Null otherwise. */
export function fourthCorner(draft: readonly LngLat[]): LngLat | null {
  if (draft.length !== 3) return null;
  const [a, b, c] = draft;
  const p = makeProjection(b);
  const [ax, ay] = p.toXY(a);
  const [cx, cy] = p.toXY(c);
  return p.toLngLat([ax + cx, ay + cy]);
}

const metres = (a: LngLat, b: LngLat): number => Math.hypot(...makeProjection(a).toXY(b));

/**
 * The point a corner goes to for the pointer at `raw`: the first corner within CLOSE_PX (with three or more
 * placed), else the suggested fourth corner within SUGGEST_PX, else the survey snap `hit`, else the raw point.
 * `free` (Alt held, or snapping off) keeps only the close target.
 */
export function pickDraftSnap(raw: LngLat, draft: readonly LngLat[], hit: SnapResult | null, metresPerPx: number, free = false, isRoad = false): DraftSnap {
  if (draft.length >= 3 && metres(raw, draft[0]) <= CLOSE_PX * metresPerPx) return { at: draft[0], kind: 'close', label: SNAP_WORDS.close, road: false };
  const fourth = free ? null : fourthCorner(draft);
  if (fourth && metres(raw, fourth) <= SUGGEST_PX * metresPerPx) return { at: fourth, kind: 'suggest', label: SNAP_WORDS.suggest, road: false };
  if (hit && !free) return { at: hit.at, kind: 'snap', label: hit.label, road: isRoad };
  return { at: raw, kind: 'free', label: SNAP_WORDS.free, road: false };
}

/** Below this size on screen, px across its larger side, a plot's handles are drawn smaller. */
export const SMALL_PLOT_PX = 160;

/** Whether a plot `w` by `h` px on screen gets the smaller handles. */
export function handlesSmall(w: number, h: number): boolean {
  return Math.max(w, h) < SMALL_PLOT_PX;
}

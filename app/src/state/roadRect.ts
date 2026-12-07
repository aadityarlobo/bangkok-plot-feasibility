// A plot made from the road: a frontage along the road edge, and a rectangle at right angles to it, growing
// into the block. Pure. The frame is kept in metres on a flat projection about the frontage's start, so the
// same frame always gives the same corners; every corner goes on the link grid (snapToLinkGrid).

import type { Corner, LngLat } from '../types';
import { lngLatArea, makeProjection, type XY } from '../data/geo';
import { formatOneDp } from '../data/units';
import { snapToLinkGrid } from './plotEdits';

/** Shortest frontage and depth a road plot may have, m. */
export const MIN_SIDE_M = 4;
/** Longest frontage and depth the fields accept, m. */
export const MAX_SIDE_M = 1000;

export interface RectFrame {
  /** Start of the frontage, on the road line. */
  origin: LngLat;
  /** Unit vector along the frontage, in metres east and north about `origin`. */
  along: XY;
  /** Unit vector at right angles to the frontage, pointing away from the road. */
  inward: XY;
}

/** The plot's shape as made, kept beside the outline so it can be reshaped while nobody has edited it by hand. */
export type PlotShape =
  | { kind: 'road'; frame: RectFrame; frontage: number; depth: number; roadId: string; plot: Corner[] }
  | { kind: 'building'; plot: Corner[] };

/**
 * The frame for a frontage from `a` to `b`, with the plot on the side of `inwardPoint` (a point off the road,
 * on the plot's side). Null when the frontage has no length.
 */
export function frameFrom(a: LngLat, b: LngLat, inwardPoint: LngLat): RectFrame | null {
  const proj = makeProjection(a);
  const [bx, by] = proj.toXY(b);
  const len = Math.hypot(bx, by);
  if (len < 1e-6) return null;
  const along: XY = [bx / len, by / len];
  const [ix, iy] = proj.toXY(inwardPoint);
  // The perpendicular on the inward point's side; an inward point on the line itself falls back to the left.
  const left: XY = [-along[1], along[0]];
  const side = ix * left[0] + iy * left[1] < 0 ? -1 : 1;
  return { origin: a, along, inward: [left[0] * side, left[1] * side] };
}

/** Length of a frontage from `a` to `b`, m. */
export function lengthBetween(a: LngLat, b: LngLat): number {
  const [x, y] = makeProjection(a).toXY(b);
  return Math.hypot(x, y);
}

/** How far a point lies into the block from the frontage line, m; never below 0 (the rectangle only grows away from the road). */
export function depthTo(frame: RectFrame, p: LngLat): number {
  const [x, y] = makeProjection(frame.origin).toXY(p);
  return Math.max(0, x * frame.inward[0] + y * frame.inward[1]);
}

/** The four corners, road edge first: start, frontage end, far corner, far corner over the start. Not on the link grid. */
export function rectPoints(frame: RectFrame, frontage: number, depth: number): LngLat[] {
  const proj = makeProjection(frame.origin);
  const [ax, ay] = frame.along;
  const [nx, ny] = frame.inward;
  return [
    frame.origin,
    proj.toLngLat([ax * frontage, ay * frontage]),
    proj.toLngLat([ax * frontage + nx * depth, ay * frontage + ny * depth]),
    proj.toLngLat([nx * depth, ny * depth]),
  ];
}

/** The four corners on the link grid. */
export function rectCorners(frame: RectFrame, frontage: number, depth: number): LngLat[] {
  return rectPoints(frame, frontage, depth).map(snapToLinkGrid);
}

/** Corners with the given ids, in order (a reshape keeps the ids, so edge settings keep their keys). */
export function withIds(points: readonly LngLat[], ids: readonly string[]): Corner[] {
  return points.map((at, i) => ({ id: ids[i], at }));
}

const GRID = 1e-7;

/**
 * Corners for a rectangle on this frontage whose area, as the Plot section shows it (one decimal), equals
 * `area`. The depth comes from the area. Corners sit on the link grid (about 1.1 cm), and on a long rectangle one
 * grid step of a far corner moves the area by up to about 0.5 sq m, so the two far corners are then moved by a
 * few grid steps each (at most `reach` steps, about 11 cm at 10) to land on the area as displayed, with the
 * least movement. The start and the frontage end never move. Null when no depth from MIN_SIDE_M to MAX_SIDE_M
 * gives the area.
 */
export function fitArea(frame: RectFrame, frontage: number, area: number): { corners: LngLat[]; depth: number } | null {
  if (!(frontage >= MIN_SIDE_M) || !(area > 0)) return null;
  let depth = area / frontage;
  if (depth < MIN_SIDE_M || depth > MAX_SIDE_M) return null;
  // The grid moves the corners a little: correct the depth for it, twice.
  for (let i = 0; i < 2; i++) {
    const got = lngLatArea(rectCorners(frame, frontage, depth));
    depth += (area - got) / frontage;
  }
  const base = rectCorners(frame, frontage, depth);
  const target = formatOneDp(area);
  if (formatOneDp(lngLatArea(base)) === target) return { corners: base, depth };
  for (const reach of [10, 24]) {
    const hit = nudgeToArea(base, area, target, reach);
    if (hit) return { corners: hit, depth };
  }
  return { corners: base, depth };
}

interface Nudge {
  at: LngLat;
  delta: number;
  moves: number;
}

/** Moves the far corners of `base` by up to `reach` grid steps each so the area shows as `target`. */
function nudgeToArea(base: LngLat[], area: number, target: string, reach: number): LngLat[] | null {
  const [a, b, c, d] = base;
  const baseArea = lngLatArea(base);
  const options = (corner: LngLat, ring: (p: LngLat) => LngLat[]): Nudge[] => {
    const out: Nudge[] = [];
    for (let m = -reach; m <= reach; m++) {
      for (let n = -reach; n <= reach; n++) {
        const at = snapToLinkGrid([corner[0] + m * GRID, corner[1] + n * GRID]);
        out.push({ at, delta: lngLatArea(ring(at)) - baseArea, moves: Math.abs(m) + Math.abs(n) });
      }
    }
    return out;
  };
  const cs = options(c, (p) => [a, b, p, d]);
  const ds = options(d, (p) => [a, b, c, p]).sort((x, y) => x.delta - y.delta);
  const want = area - baseArea;
  const WINDOW = 0.03;
  let best: { ring: LngLat[]; moves: number; err: number } | null = null;
  for (const oc of cs) {
    // The far corners' effects add up (their cross term is under 0.01 sq m here); the exact area is checked below.
    const lo = want - oc.delta - WINDOW;
    let i = lowerBound(ds, lo);
    for (; i < ds.length && ds[i].delta <= want - oc.delta + WINDOW; i++) {
      const od = ds[i];
      const moves = oc.moves + od.moves;
      if (best && moves > best.moves) continue;
      const ring: LngLat[] = [a, b, oc.at, od.at];
      const got = lngLatArea(ring);
      if (formatOneDp(got) !== target) continue;
      const err = Math.abs(got - area);
      if (!best || moves < best.moves || (moves === best.moves && err < best.err)) best = { ring, moves, err };
    }
  }
  return best ? best.ring : null;
}

function lowerBound(xs: readonly Nudge[], v: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid].delta < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Why a frontage or depth (already rounded to 0.1 m) is refused, or null when it is long enough. */
export function sideRefusal(what: 'frontage' | 'depth', m: number): string | null {
  return m < MIN_SIDE_M ? `The ${what} must be at least 4 m. This one is ${formatOneDp(m)} m.` : null;
}

/** Same corners, compared by value. */
export function samePlot(a: readonly Corner[], b: readonly Corner[]): boolean {
  return a.length === b.length && a.every((c, i) => c.id === b[i].id && c.at[0] === b[i].at[0] && c.at[1] === b[i].at[1]);
}

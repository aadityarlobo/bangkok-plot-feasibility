// Which existing buildings stand between the camera and the plot, so they can be drawn see-through.
// Pure: works in local metres (x east, y north, z up) from data/geo makeProjection.
//
// The test is projected, not guessed by distance: the plot and what stands on it (a prism of the plot
// outline up to the tallest thing drawn) is sampled at points on its edges, corners, ground and top. A
// building is in front when the line of sight from the camera to any sample passes through the building's
// own prism (its footprint up to its height). A building behind or beside the plot never crosses those
// lines, so it stays solid.
//
// A building already drawn see-through is tested against a slightly larger target (MARGIN_M wider and
// higher), so one near the edge of the view does not switch back and forth as the camera turns.

import type { XY } from '../data/geo';
import { pointInRing, signedArea } from '../data/geo';

export type V3 = [number, number, number];

export interface Prism {
  id: number;
  /** Footprint, open ring, local metres. */
  ring: XY[];
  /** Height of the roof, m. */
  h: number;
  /** minX, minY, maxX, maxY. */
  box: [number, number, number, number];
}

export interface Target {
  /** Sample points of the plot and what stands on it. */
  points: V3[];
  box: [number, number, number, number];
}

/** How much wider and higher the target is for a building already see-through, m. */
export const MARGIN_M = 3;
/** Lowest target height, m: even a bare plot has its ground and its edge lines to keep in view. */
export const MIN_TOP_M = 3;

const openRing = (ring: readonly XY[]): XY[] => {
  const n = ring.length;
  return n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? ring.slice(0, -1) : [...ring];
};

export function prismOf(id: number, ring: readonly XY[], h: number): Prism {
  const r = openRing(ring);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of r) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { id, ring: r, h, box: [minX, minY, maxX, maxY] };
}

/**
 * Sample points of the plot outline as a prism from the ground to `top`, grown outward by `grow` metres.
 * Points along every edge at the ground, half height and top; up each corner; and a grid over the ground
 * and the top inside the outline. Samples sit 0.3 m inside the outline, so a neighbour built right on the
 * boundary does not count as standing on the plot.
 */
export function targetOf(ring: readonly XY[], top: number, grow = 0): Target {
  const r = openRing(ring);
  const n = r.length;
  if (n < 3) return { points: [], box: [0, 0, 0, 0] };
  const t = Math.max(MIN_TOP_M, top) + grow;
  const cx = r.reduce((s, p) => s + p[0], 0) / n;
  const cy = r.reduce((s, p) => s + p[1], 0) / n;
  // Each corner moved away from the centre by `grow - 0.3` m.
  const pts: XY[] = r.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1;
    const k = (grow - 0.3) / d;
    return [x + (x - cx) * k, y + (y - cy) * k];
  });
  let perimeter = 0;
  for (let i = 0; i < n; i++) perimeter += Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]);
  const step = Math.max(2, perimeter / 60);
  const out: V3[] = [];
  const levels = [0, t / 2, t];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < k; j++) {
      const x = a[0] + ((b[0] - a[0]) * j) / k;
      const y = a[1] + ((b[1] - a[1]) * j) / k;
      for (const z of levels) out.push([x, y, z]);
    }
    for (const f of [0.25, 0.75]) out.push([a[0], a[1], t * f]);
  }
  const area = Math.abs(signedArea(pts));
  const grid = Math.max(3, Math.sqrt(area) / 5);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  for (let x = minX + grid / 2; x < maxX; x += grid) {
    for (let y = minY + grid / 2; y < maxY; y += grid) {
      if (!pointInRing([x, y], pts)) continue;
      out.push([x, y, 0], [x, y, t]);
    }
  }
  return { points: out, box: [minX, minY, maxX, maxY] };
}

/** True when the segment a-b (2D) meets the polygon: an end inside, or an edge crossed. */
function segmentMeetsRing(ax: number, ay: number, bx: number, by: number, ring: readonly XY[]): boolean {
  if (pointInRing([ax, ay], ring) || pointInRing([bx, by], ring)) return true;
  const n = ring.length;
  const dx = bx - ax;
  const dy = by - ay;
  for (let i = 0; i < n; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const den = dx * ey - dy * ex;
    if (den === 0) continue;
    const t = ((p[0] - ax) * ey - (p[1] - ay) * ex) / den;
    const u = ((p[0] - ax) * dy - (p[1] - ay) * dx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}

/** True when the line of sight from `cam` to sample `s` passes through the prism. */
export function blocksSight(p: Prism, s: V3, cam: V3): boolean {
  const rise = cam[2] - s[2];
  if (rise <= 0) return false;
  if (p.h <= s[2]) return false;
  // The sight line is below the roof only up to t = (h - z) / rise; past that it clears the building.
  const tMax = Math.min(1, (p.h - s[2]) / rise);
  const ex = s[0] + (cam[0] - s[0]) * tMax;
  const ey = s[1] + (cam[1] - s[1]) * tMax;
  const [x0, y0, x1, y1] = p.box;
  if (Math.max(s[0], ex) < x0 || Math.min(s[0], ex) > x1 || Math.max(s[1], ey) < y0 || Math.min(s[1], ey) > y1) return false;
  return segmentMeetsRing(s[0], s[1], ex, ey, p.ring);
}

/** True when the building hides any sample of the target from the camera. */
export function hidesTarget(p: Prism, target: Target, cam: V3): boolean {
  for (const s of target.points) if (blocksSight(p, s, cam)) return true;
  return false;
}

/** The ground box the sight lines from the target to the camera cross below `hMax` m. */
function sightBox(target: Target, cam: V3, hMax: number): [number, number, number, number] {
  const [x0, y0, x1, y1] = target.box;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const k = cam[2] > 0 ? Math.min(1, hMax / cam[2]) : 1;
  const dx = (cam[0] - cx) * k;
  const dy = (cam[1] - cy) * k;
  return [Math.min(x0, x0 + dx), Math.min(y0, y0 + dy), Math.max(x1, x1 + dx), Math.max(y1, y1 + dy)];
}

/**
 * Buildings standing in front of the target. `previous` are the ones see-through now: they stay so while
 * they hide any part of the wider `held` target, so a building at the threshold does not flicker.
 */
export function frontOf(prisms: readonly Prism[], cam: V3, target: Target, held: Target = target, previous: ReadonlySet<number> = new Set()): Set<number> {
  const out = new Set<number>();
  if (!target.points.length) return out;
  let hMax = 0;
  for (const p of prisms) if (p.h > hMax) hMax = p.h;
  const [bx0, by0, bx1, by1] = sightBox(held, cam, hMax);
  for (const p of prisms) {
    const [x0, y0, x1, y1] = p.box;
    if (x1 < bx0 || x0 > bx1 || y1 < by0 || y0 > by1) continue;
    if (hidesTarget(p, previous.has(p.id) ? held : target, cam)) out.add(p.id);
  }
  return out;
}

/** Sum of the heights of the buildings in front: low when few and low buildings stand in the way. */
export function frontScore(prisms: readonly Prism[], cam: V3, target: Target): number {
  const ids = frontOf(prisms, cam, target);
  let sum = 0;
  for (const p of prisms) if (ids.has(p.id)) sum += p.h;
  return sum;
}

/**
 * The camera position for a view: looking at `centre` (local metres, on the ground) from `distance` metres
 * away, at a MapLibre bearing and pitch (degrees; pitch 0 looks straight down).
 */
export function cameraAt(centre: XY, distance: number, bearing: number, pitch: number): V3 {
  const b = (bearing * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  const flat = Math.sin(p) * distance;
  return [centre[0] - Math.sin(b) * flat, centre[1] - Math.cos(b) * flat, Math.cos(p) * distance];
}

/**
 * Picks, from candidate bearings (the first is preferred on a tie), the one with the fewest and lowest
 * buildings in front. `cameraFor` gives the camera a bearing would put the view at.
 */
export function clearestBearing(candidates: readonly number[], prisms: readonly Prism[], target: Target, cameraFor: (bearing: number) => V3 | null): number {
  let best = candidates[0];
  let bestScore = Infinity;
  for (const b of candidates) {
    const cam = cameraFor(b);
    if (!cam) continue;
    const s = frontScore(prisms, cam, target);
    if (s < bestScore - 1e-6) {
      best = b;
      bestScore = s;
    }
  }
  return best;
}

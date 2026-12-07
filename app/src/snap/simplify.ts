// Outline simplification in metres: Douglas-Peucker, then removal of near-collinear corners.
// Both keep original vertices only (they return indices), so a kept corner is an exact survey point.

import type { XY } from '../data/geo';

function segDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas-Peucker on pts[first..last], where index n means pts[0] (the ring's closing vertex); marks kept indices in `keep`. Iterative. */
function dpRange(pts: readonly XY[], first: number, last: number, eps: number, keep: Uint8Array): void {
  const n = pts.length;
  keep[first] = 1;
  keep[last] = 1;
  const stack: number[] = [first, last];
  while (stack.length) {
    const b = stack.pop() as number;
    const a = stack.pop() as number;
    const pa = pts[a % n];
    const pb = pts[b % n];
    let worst = -1;
    let worstD = eps;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pa, pb);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push(a, worst, worst, b);
    }
  }
}

/** Drops a trailing vertex equal to the first (GeoJSON closes rings) and consecutive duplicates. Returns kept indices. */
export function openRingIndices(ring: readonly XY[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (out.length) {
      const q = ring[out[out.length - 1]];
      if (Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9) continue;
    }
    out.push(i);
  }
  while (out.length > 1) {
    const p = ring[out[out.length - 1]];
    const q = ring[out[0]];
    if (Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9) out.pop();
    else break;
  }
  return out;
}

/**
 * Simplifies a closed ring (given open: first vertex not repeated). Douglas-Peucker with `eps` metres, split at
 * vertex 0 and the vertex farthest from it; then repeatedly removes corners that turn by less than `minTurnDeg`.
 * Returns indices into `ring`, in order. May return fewer than 3 indices for a degenerate ring.
 */
export function simplifyRing(ring: readonly XY[], eps: number, minTurnDeg: number): number[] {
  const n = ring.length;
  if (n <= 3) return ring.map((_, i) => i);
  let far = 1;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const keep = new Uint8Array(n + 1);
  dpRange(ring, 0, far, eps, keep);
  dpRange(ring, far, n, eps, keep);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) idx.push(i);
  return dropCollinear(ring, idx, minTurnDeg);
}

/** Removes in place (and returns `idx`), one at a time and deterministically, the vertex with the smallest turn while it turns less than `minTurnDeg`. */
export function dropCollinear(ring: readonly XY[], idx: number[], minTurnDeg: number): number[] {
  const out = idx;
  const minTurn = (minTurnDeg * Math.PI) / 180;
  while (out.length > 3) {
    let worst = -1;
    let worstTurn = minTurn;
    for (let k = 0; k < out.length; k++) {
      const a = ring[out[(k - 1 + out.length) % out.length]];
      const b = ring[out[k]];
      const c = ring[out[(k + 1) % out.length]];
      const t = turnAngle(a, b, c);
      if (t < worstTurn) {
        worstTurn = t;
        worst = k;
      }
    }
    if (worst < 0) break;
    out.splice(worst, 1);
  }
  return out;
}

/** Absolute change of direction at b, radians, 0 (straight on) to pi (doubling back). Zero-length legs count as straight. */
export function turnAngle(a: XY, b: XY, c: XY): number {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const vx = c[0] - b[0];
  const vy = c[1] - b[1];
  const lu = Math.hypot(ux, uy);
  const lv = Math.hypot(vx, vy);
  if (lu === 0 || lv === 0) return 0;
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
}

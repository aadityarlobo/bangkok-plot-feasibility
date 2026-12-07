// Ear-clipping triangulation of one polygon with holes, for the OBJ caps. Holes are joined to the outer ring by
// bridges (two-way cuts) first, then ears are clipped. Indices refer to the part's vertices in order: the outer
// ring's, then each hole's, so a writer can share them with the walls. Triangles come out counter-clockwise.
// (MapLibre pulls in earcut, but the app does not depend on it directly, so this stays self-contained.)

import type { Part, XY } from './model';

export type Tri = [number, number, number];

const cross3 = (a: XY, b: XY, c: XY): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const same = (a: XY, b: XY): boolean => a[0] === b[0] && a[1] === b[1];

/** Proper crossing of segments a-b and c-d (touching at an end does not count). */
function crosses(a: XY, b: XY, c: XY, d: XY): boolean {
  const d1 = cross3(a, b, c);
  const d2 = cross3(a, b, d);
  const d3 = cross3(c, d, a);
  const d4 = cross3(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function inRing(p: XY, r: readonly XY[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i];
    const b = r[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

const inPart = (p: XY, part: Part): boolean => inRing(p, part[0]) && part.slice(1).every((h) => !inRing(p, h));

/** True when q is inside or on triangle a-b-c (counter-clockwise). */
function inTri(q: XY, a: XY, b: XY, c: XY): boolean {
  return cross3(a, b, q) >= 0 && cross3(b, c, q) >= 0 && cross3(c, a, q) >= 0;
}

/** Joins the holes into the outer ring; returns a single ring of vertex indices. */
function bridge(part: Part, pts: XY[]): number[] {
  const starts: number[] = [];
  let k = 0;
  for (const r of part) {
    starts.push(k);
    k += r.length;
  }
  let ring: number[] = part[0].map((_, i) => i);
  const holes = part.slice(1).map((r, h) => r.map((_, i) => starts[h + 1] + i));
  // Rightmost hole first, as is usual, so later bridges see earlier ones.
  const maxX = (h: number[]): number => Math.max(...h.map((i) => pts[i][0]));
  holes.sort((a, b) => maxX(b) - maxX(a));
  const pending = holes.slice();
  while (pending.length) {
    const hole = pending.shift() as number[];
    // Hole vertex to bridge from: the rightmost.
    let mi = 0;
    for (let i = 1; i < hole.length; i++) if (pts[hole[i]][0] > pts[hole[mi]][0]) mi = i;
    const m = pts[hole[mi]];
    const edges: [XY, XY][] = [];
    for (let i = 0; i < ring.length; i++) edges.push([pts[ring[i]], pts[ring[(i + 1) % ring.length]]]);
    for (const h of [hole, ...pending]) for (let i = 0; i < h.length; i++) edges.push([pts[h[i]], pts[h[(i + 1) % h.length]]]);
    const count = new Map<number, number>();
    for (const i of ring) count.set(i, (count.get(i) ?? 0) + 1);
    // The nearest ring vertex the hole vertex can see; vertices already used by a bridge only as a last resort.
    let best = -1;
    let bestScore = Infinity;
    for (let pos = 0; pos < ring.length; pos++) {
      const p = pts[ring[pos]];
      if (same(p, m)) continue;
      if (edges.some(([a, b]) => crosses(m, p, a, b))) continue;
      const mid: XY = [(m[0] + p[0]) / 2, (m[1] + p[1]) / 2];
      if (!inPart(mid, part)) continue;
      // The bridge must leave p into the polygon's interior wedge at this occurrence.
      const prev = pts[ring[(pos - 1 + ring.length) % ring.length]];
      const next = pts[ring[(pos + 1) % ring.length]];
      const convex = cross3(prev, p, next) >= 0;
      const left1 = cross3(prev, p, m) >= 0;
      const left2 = cross3(p, next, m) >= 0;
      if (convex ? !(left1 && left2) : !(left1 || left2)) continue;
      const d = Math.hypot(p[0] - m[0], p[1] - m[1]) + ((count.get(ring[pos]) ?? 0) > 1 ? 1e9 : 0);
      if (d < bestScore) {
        bestScore = d;
        best = pos;
      }
    }
    if (best < 0) best = 0;
    const holeSeq = [...hole.slice(mi), ...hole.slice(0, mi), hole[mi]];
    ring = [...ring.slice(0, best + 1), ...holeSeq, ...ring.slice(best)];
  }
  return ring;
}

/** Triangles (vertex indices into the part's flattened vertices) covering the part. */
export function triangulate(part: Part): Tri[] {
  const pts: XY[] = part.flat();
  const ring = bridge(part, pts);
  const tris: Tri[] = [];
  const idx = ring.slice();
  const isEar = (i: number, strict: boolean): boolean => {
    const n = idx.length;
    const a = pts[idx[(i - 1 + n) % n]];
    const b = pts[idx[i]];
    const c = pts[idx[(i + 1) % n]];
    const cr = cross3(a, b, c);
    if (strict ? cr <= 0 : cr < -1e-12) return false;
    if (cr <= 0) return true; // a degenerate (flat) ear: no area to overlap anything
    for (let j = 0; j < n; j++) {
      const q = pts[idx[j]];
      if (same(q, a) || same(q, b) || same(q, c)) continue;
      if (inTri(q, a, b, c)) return false;
    }
    return true;
  };
  const clip = (i: number): void => {
    const n = idx.length;
    tris.push([idx[(i - 1 + n) % n], idx[i], idx[(i + 1) % n]]);
    idx.splice(i, 1);
  };
  while (idx.length > 3) {
    let done = false;
    for (const strict of [true, false]) {
      for (let i = 0; i < idx.length; i++) {
        if (isEar(i, strict)) {
          clip(i);
          done = true;
          break;
        }
      }
      if (done) break;
    }
    if (!done) {
      // No clean ear (bad input): clip the most convex corner so the loop always ends.
      let bi = 0;
      let bc = -Infinity;
      for (let i = 0; i < idx.length; i++) {
        const n = idx.length;
        const c = cross3(pts[idx[(i - 1 + n) % n]], pts[idx[i]], pts[idx[(i + 1) % n]]);
        if (c > bc) {
          bc = c;
          bi = i;
        }
      }
      clip(bi);
    }
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

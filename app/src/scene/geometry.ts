// Small geometry for drawing the results: insetting a plate a few centimetres so it never shares a face
// with the allowed space, the edge lines of a stack of slices, and clearing map labels around the plot.
// Pure. Works in local metres (data/geo makeProjection) and returns lon/lat.

import type { LngLat } from '../types';
import { makeProjection, signedArea, type Projection, type XY } from '../data/geo';

/** A point in the scene: longitude, latitude, metres above ground. */
export type P3 = [number, number, number];
export interface Segment {
  a: P3;
  b: P3;
}

type Ring = LngLat[];
type Polygon = Ring[];

const openRing = (r: readonly LngLat[]): LngLat[] => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : [...r]);

/**
 * Moves every edge of a ring inward (into the polygon) by `d` metres, keeping the corners mitred. Meant for
 * small offsets (centimetres), where a ring never collapses; a mitre is capped at 4 times the offset.
 * `inward` false moves the ring outward (used for holes, which shrink the solid when they grow).
 */
export function offsetRing(ring: readonly LngLat[], d: number, proj: Projection, inward = true): LngLat[] {
  const pts = openRing(ring).map(proj.toXY);
  const n = pts.length;
  if (n < 3 || d === 0) return openRing(ring);
  const ccw = signedArea(pts) > 0;
  // Left normal points inside for a counter-clockwise ring.
  const side = (ccw ? 1 : -1) * (inward ? 1 : -1);
  const normal = (a: XY, b: XY): XY => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [(-dy / len) * side, (dx / len) * side];
  };
  return pts.map((p, i) => {
    const n0 = normal(pts[(i - 1 + n) % n], p);
    const n1 = normal(p, pts[(i + 1) % n]);
    const bx = n0[0] + n1[0];
    const by = n0[1] + n1[1];
    const cos = (n0[0] * n1[0] + n0[1] * n1[1] + 1) / 2;
    const len = Math.hypot(bx, by);
    if (len < 1e-9) return proj.toLngLat([p[0] + n0[0] * d, p[1] + n0[1] * d]);
    const k = Math.min(4, 1 / Math.sqrt(Math.max(cos, 1e-6)));
    return proj.toLngLat([p[0] + (bx / len) * d * k, p[1] + (by / len) * d * k]);
  });
}

/** Every polygon of a multipolygon shrunk by `d` metres: outer rings inward, holes outward. */
export function insetMulti(multi: readonly Polygon[], d: number): Polygon[] {
  const first = multi[0]?.[0]?.[0];
  if (!first) return [];
  const proj = makeProjection(first);
  return multi.map((poly) => poly.map((ring, i) => offsetRing(ring, d, proj, i === 0)));
}

/** The outline of every ring of a multipolygon at one height. */
export function outlineAt(multi: readonly Polygon[], z: number): Segment[] {
  const out: Segment[] = [];
  for (const poly of multi) {
    for (const r of poly) {
      const ring = openRing(r);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        out.push({ a: [a[0], a[1], z], b: [b[0], b[1], z] });
      }
    }
  }
  return out;
}

/** Turn at corner i of a ring, degrees (0 where the ring runs straight on). */
function turnAt(ring: readonly LngLat[], i: number): number {
  const n = ring.length;
  const k = Math.cos((ring[i][1] * Math.PI) / 180);
  const a = ring[(i - 1 + n) % n];
  const p = ring[i];
  const b = ring[(i + 1) % n];
  const d0 = [(p[0] - a[0]) * k, p[1] - a[1]];
  const d1 = [(b[0] - p[0]) * k, b[1] - p[1]];
  const l = Math.hypot(d0[0], d0[1]) * Math.hypot(d1[0], d1[1]);
  if (!l) return 0;
  const cos = Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1]) / l));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Upright lines at the corners of a multipolygon, from `z0` to `z1`. Corners where the outline turns by
 * less than `minTurn` degrees (points along a nearly straight edge) get none, so only real corners show.
 */
export function uprights(multi: readonly Polygon[], z0: number, z1: number, minTurn = 0): Segment[] {
  const out: Segment[] = [];
  for (const poly of multi) {
    for (const r of poly) {
      const ring = openRing(r);
      ring.forEach((p, i) => {
        if (minTurn > 0 && turnAt(ring, i) < minTurn) return;
        out.push({ a: [p[0], p[1], z0], b: [p[0], p[1], z1] });
      });
    }
  }
  return out;
}

export interface Level {
  polygons: readonly Polygon[];
  base: number;
  top: number;
}

const sameShape = (a: readonly Polygon[], b: readonly Polygon[]): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The crisp outline of a stack of slices: one outline wherever the shape changes (the top of each step
 * and its foot), and the uprights of each step. Runs of identical slices draw as one block.
 */
export function stackEdges(levels: readonly Level[], minTurn = 0): Segment[] {
  const out: Segment[] = [];
  let i = 0;
  while (i < levels.length) {
    let j = i;
    while (j + 1 < levels.length && sameShape(levels[j + 1].polygons, levels[i].polygons) && Math.abs(levels[j + 1].base - levels[j].top) < 1e-6) j++;
    const { polygons } = levels[i];
    const z0 = levels[i].base;
    const z1 = levels[j].top;
    out.push(...outlineAt(polygons, z0), ...outlineAt(polygons, z1), ...uprights(polygons, z0, z1, minTurn));
    i = j + 1;
  }
  return out;
}

/** Centre and radius (m) of a ring, for clearing labels around it. */
export function ringCircle(ring: readonly LngLat[]): { centre: LngLat; radius: number } {
  const pts = openRing(ring);
  const centre: LngLat = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const proj = makeProjection(centre);
  const radius = Math.max(0, ...pts.map((p) => Math.hypot(...proj.toXY(p))));
  return { centre, radius };
}

/**
 * The parts of some polylines that lie outside a circle, so map labels never sit on the result. Each
 * segment is cut where it crosses the circle; the pieces outside are kept in order.
 */
export function linesOutsideCircle(lines: readonly (readonly LngLat[])[], centre: LngLat, radius: number): LngLat[][] {
  const proj = makeProjection(centre);
  const r2 = radius * radius;
  const out: LngLat[][] = [];
  for (const line of lines) {
    let current: LngLat[] = [];
    const flush = () => {
      if (current.length >= 2) out.push(current);
      current = [];
    };
    for (let i = 0; i + 1 < line.length; i++) {
      const a = proj.toXY(line[i]);
      const b = proj.toXY(line[i + 1]);
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      // Where |a + t (b - a)| = r, for t in 0..1.
      const qa = dx * dx + dy * dy;
      const qb = 2 * (a[0] * dx + a[1] * dy);
      const qc = a[0] * a[0] + a[1] * a[1] - r2;
      const inside = (t: number) => {
        const x = a[0] + dx * t;
        const y = a[1] + dy * t;
        return x * x + y * y < r2;
      };
      const disc = qb * qb - 4 * qa * qc;
      const cuts = [0, 1];
      if (qa > 0 && disc > 0) {
        const s = Math.sqrt(disc);
        for (const t of [(-qb - s) / (2 * qa), (-qb + s) / (2 * qa)]) if (t > 0 && t < 1) cuts.push(t);
      }
      cuts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const t0 = cuts[k];
        const t1 = cuts[k + 1];
        if (inside((t0 + t1) / 2)) {
          flush();
          continue;
        }
        const p0 = proj.toLngLat([a[0] + dx * t0, a[1] + dy * t0]);
        const p1 = proj.toLngLat([a[0] + dx * t1, a[1] + dy * t1]);
        if (!current.length) current.push(p0);
        current.push(p1);
      }
    }
    flush();
  }
  return out;
}

/**
 * A map bearing that looks at the plot from across its longest road edge (the road is open ground, so
 * nothing stands between the camera and the building), turned `oblique` degrees so its faces read in 3D.
 * Null when no edge faces a road.
 */
export function bearingFromRoad(ring: readonly LngLat[], roadEdges: readonly number[], oblique = -28): number | null {
  if (ring.length < 3 || !roadEdges.length) return null;
  const proj = makeProjection(ring[0]);
  const pts = ring.map(proj.toXY);
  const len = (i: number) => Math.hypot(pts[(i + 1) % pts.length][0] - pts[i][0], pts[(i + 1) % pts.length][1] - pts[i][1]);
  const i = [...roadEdges].sort((a, b) => len(b) - len(a))[0];
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  const ccw = signedArea(pts) > 0;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  // The inward normal: left of the edge for a counter-clockwise ring.
  const nx = ccw ? -dy : dy;
  const ny = ccw ? dx : -dx;
  const azimuth = (Math.atan2(nx, ny) * 180) / Math.PI;
  return (((azimuth + oblique + 540) % 360) - 180);
}

/**
 * Where the map's centre goes when the view turns from bearing `from` to `to` about `target`, so the target
 * keeps its place on screen: the centre's offset from the target, in screen-aligned ground axes, is kept.
 */
export function orbitCentre(centre: LngLat, target: LngLat, from: number, to: number): LngLat {
  if (from === to) return centre;
  const proj = makeProjection(target);
  const [x, y] = proj.toXY(centre);
  const a = (from * Math.PI) / 180;
  const b = (to * Math.PI) / 180;
  // Screen right and screen up, on the ground, at a bearing.
  const u = x * Math.cos(a) - y * Math.sin(a);
  const v = x * Math.sin(a) + y * Math.cos(a);
  return proj.toLngLat([u * Math.cos(b) + v * Math.sin(b), -u * Math.sin(b) + v * Math.cos(b)]);
}

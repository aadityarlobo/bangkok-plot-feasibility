// Boolean operations through Clipper2, used for every operation except the few kept on polygon-clipping
// in clip.ts. Input points are snapped to the same 1 mm grid as before (SPEC 15.E.5), so equal points stay
// exactly equal; the clipper then works in micrometres (see FINE) so the crossing points it creates sit
// where polygon-clipping's floating-point crossings sat, to well under the displayed precision.
//
// Library, chosen 7 Dec for speed (break-test defect 5): clipper2-ts 3.0.0 (npm), a TypeScript port of
// Angus Johnson's Clipper2, Boost Software License 1.0, https://github.com/countertype/clipper2-ts. Pure
// JavaScript with no dependencies (about 110 kB unminified), so it runs in the Web Worker and in Node tests
// alike; no WebAssembly to load. On the unions of many buffer parts that the plate clean-up and the slope
// cut build it is about ten times faster than polygon-clipping.
//
// Results are returned in polygon-clipping's form, because later steps read the shape of each piece (convex
// or not, largest piece, first vertex): each polygon is its first ring less the rest; pieces that touch at
// a corner are separate polygons; outer rings run counter-clockwise and holes clockwise, each from its
// lowest-left vertex. Inputs keep polygon-clipping's meaning too: every ring is oriented (outer
// counter-clockwise, holes clockwise) and the NonZero fill rule is used, so several polygons are unioned.

import { ClipType, Clipper64, FillRule, PolyTree64 } from 'clipper2-ts';
import type { Path64, Paths64, PolyPath64 } from 'clipper2-ts';
import { MODEL } from '../rules';
import { interiorPoint, pointInRing, polyArea, ringSignedArea } from './geom';
import type { MPoly, Poly, Pt, Ring } from './geom';
import { GeometryError } from './clip';


const SCALE = 1 / MODEL.snap;
/**
 * Clipper units per millimetre: crossing points are rounded to a micrometre, not to the millimetre grid.
 * (At 10 micrometres two of the fifty snapshot plots moved by 1 sq m; at 1 micrometre none did.) The
 * library keeps exact integer arithmetic beyond 2^53 products, so plots far from the origin stay correct.
 */
const FINE = 1000;
const UNIT = SCALE * FINE;
/** Shifts tried in turn, in metres (well under the snapping grid's effect on areas). */
const SHIFTS: Pt[] = [
  [0, 0],
  [0.00037, 0.00071],
  [-0.00063, 0.00029],
];

/** A ring on the integer grid, repeated points dropped, oriented counter-clockwise (ccw) or clockwise. */
function toPath(r: Ring, s: Pt, ccw: boolean): Path64 {
  const out: Path64 = [];
  for (const p of r) {
    const x = Math.round((p[0] + s[0]) * SCALE) * FINE;
    const y = Math.round((p[1] + s[1]) * SCALE) * FINE;
    const last = out[out.length - 1];
    if (!last || last.x !== x || last.y !== y) out.push({ x, y });
  }
  while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  if (out.length < 3) return [];
  let a = 0;
  for (let i = 0, n = out.length; i < n; i++) {
    const p = out[i];
    const q = out[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  if (a === 0) return [];
  if (a > 0 !== ccw) out.reverse();
  return out;
}

function addPoly(paths: Paths64, p: Poly, s: Pt): void {
  const outer = toPath(p[0] ?? [], s, true);
  if (outer.length === 0) return;
  paths.push(outer);
  for (let i = 1; i < p.length; i++) {
    const h = toPath(p[i], s, false);
    if (h.length) paths.push(h);
  }
}

function toPaths(m: MPoly, s: Pt, into: Paths64 = []): Paths64 {
  for (const p of m) addPoly(into, p, s);
  return into;
}

function fromPath(path: Path64, s: Pt): Ring {
  return path.map((q): Pt => [q.x / UNIT - s[0], q.y / UNIT - s[1]]);
}

function pathArea2(p: Path64): number {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const u = p[i];
    const v = p[(i + 1) % n];
    a += u.x * v.y - v.x * u.y;
  }
  return a;
}

/**
 * Split a ring at every vertex it passes twice into simple loops. Clipper2 joins pieces that touch at a
 * corner into one ring through that corner; polygon-clipping returned them as separate rings, and the
 * pieces' shapes (convex or not, largest piece) feed later decisions, so its form is kept.
 */
/** Whether any vertex may repeat (a hash test; a collision only sends the ring through the exact split). */
function hasRepeat(path: Path64): boolean {
  const seen = new Set<number>();
  for (const q of path) {
    const h = Math.imul(q.x | 0, 73856093) ^ Math.imul(q.y | 0, 19349663);
    if (seen.has(h)) return true;
    seen.add(h);
  }
  return false;
}

function splitLoops(path: Path64): Path64[] {
  if (!hasRepeat(path)) return pathArea2(path) !== 0 ? [path] : [];
  const loops: Path64[] = [];
  let cur: Path64 = [];
  const seen = new Map<string, number>();
  for (const q of path) {
    const key = `${q.x},${q.y}`;
    const j = seen.get(key);
    if (j === undefined) {
      seen.set(key, cur.length);
      cur.push(q);
      continue;
    }
    loops.push(cur.slice(j));
    for (let k = j + 1; k < cur.length; k++) seen.delete(`${cur[k].x},${cur[k].y}`);
    cur = cur.slice(0, j + 1);
  }
  loops.push(cur);
  return loops.filter((l) => l.length >= 3 && pathArea2(l) !== 0);
}

/** Ring in metres, counter-clockwise for an outer ring and clockwise for a hole, from its lowest-left corner (as polygon-clipping gave it). */
function ringOut(path: Path64, s: Pt, outer: boolean): Ring {
  const r = fromPath(path, s);
  if (ringSignedArea(r) > 0 !== outer) r.reverse();
  let k = 0;
  for (let i = 1; i < r.length; i++) if (r[i][0] < r[k][0] || (r[i][0] === r[k][0] && r[i][1] < r[k][1])) k = i;
  return k ? [...r.slice(k), ...r.slice(0, k)] : r;
}

/** Outer rings with their holes, from the tree (islands inside holes become polygons of their own). */
function fromTree(tree: PolyPath64, s: Pt, out: MPoly): MPoly {
  for (let i = 0; i < tree.count; i++) {
    const node = tree.child(i);
    if (!node.polygon || node.polygon.length < 3) continue;
    const sign = Math.sign(pathArea2(node.polygon));
    const outers: Path64[] = [];
    const holes: Path64[] = [];
    for (const l of splitLoops(node.polygon)) (Math.sign(pathArea2(l)) === sign ? outers : holes).push(l);
    for (let j = 0; j < node.count; j++) {
      const hole = node.child(j);
      if (hole.polygon && hole.polygon.length >= 3) for (const l of splitLoops(hole.polygon)) (Math.sign(pathArea2(l)) === sign ? outers : holes).push(l);
      fromTree(hole, s, out);
    }
    const polys: Poly[] = outers.map((o) => [ringOut(o, s, true)]);
    for (const h of holes) {
      const ring = ringOut(h, s, false);
      let target = polys[0];
      if (polys.length > 1) {
        const at = interiorPoint([ring.slice().reverse()]);
        let best = Infinity;
        for (const p of polys) {
          const a = ringSignedArea(p[0]);
          if (a < best && pointInRing(at, p[0])) {
            best = a;
            target = p;
          }
        }
      }
      target?.push(ring);
    }
    for (const p of polys) if (polyArea(p) > 0) out.push(p);
  }
  return out;
}

function exec(ct: ClipType, subject: Paths64, clip: Paths64 | null, s: Pt): MPoly {
  const c = new Clipper64();
  c.addSubject(subject);
  if (clip && clip.length) c.addClip(clip);
  const tree = new PolyTree64();
  if (!c.execute(ct, FillRule.NonZero, tree)) throw new GeometryError('clipping failed');
  return fromTree(tree, s, []);
}

function run(op: (s: Pt) => MPoly): MPoly {
  let message = 'clipping failed';
  for (const s of SHIFTS) {
    try {
      return op(s);
    } catch (e) {
      message = e instanceof Error ? e.message : message;
    }
  }
  throw new GeometryError(message);
}

export function union(...gs: MPoly[]): MPoly {
  return run((s) => {
    const paths: Paths64 = [];
    for (const g of gs) toPaths(g, s, paths);
    if (!paths.length) return [];
    return exec(ClipType.Union, paths, null, s);
  });
}

export function intersect(a: MPoly, b: MPoly): MPoly {
  return run((s) => {
    const pa = toPaths(a, s);
    const pb = toPaths(b, s);
    if (!pa.length || !pb.length) return [];
    return exec(ClipType.Intersection, pa, pb, s);
  });
}

/** a minus every polygon in the clip list, in one sweep. */
export function difference(a: MPoly, clips: MPoly): MPoly {
  return run((s) => {
    const pa = toPaths(a, s);
    if (!pa.length) return [];
    const pc = toPaths(clips, s);
    return exec(pc.length ? ClipType.Difference : ClipType.Union, pa, pc, s);
  });
}

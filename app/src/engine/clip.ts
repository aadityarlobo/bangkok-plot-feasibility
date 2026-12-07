// Boolean operations through polygon-clipping, on a 1 mm integer grid (SPEC 15.E.5): coordinates are
// scaled to whole millimetres before every operation, so equal points are exactly equal. The library
// can still fail on near-degenerate input; each operation is then retried with the whole input shifted
// by a fixed sub-millimetre offset (deterministic), and a final failure becomes a GeometryError, which
// evaluate() reports as a problem.
//
// Library: polygon-clipping 0.15 (MIT). Since 7 Dec most operations go through Clipper2 (clipper.ts), which
// is much faster. Three stay here because their results feed long searches where polygon-clipping's own
// output (including its shifted retries on degenerate input) is the recorded answer, and Clipper2 moved
// figures on dragged plots by 1 to 3 sq m: the buildable footprint (setbacks.ts) and the inset and the
// final cut of the plate clean-up (morph.ts openPiece).

import pc from 'polygon-clipping';
import type { MultiPolygon, Polygon } from 'polygon-clipping';
import { MODEL } from '../rules';
import { orientPoly, polyArea } from './geom';
import type { MPoly, Poly, Pt, Ring } from './geom';

export class GeometryError extends Error {}

const SCALE = 1 / MODEL.snap;
/** Shifts tried in turn, in metres (well under the snapping grid's effect on areas). */
const SHIFTS: Pt[] = [
  [0, 0],
  [0.00037, 0.00071],
  [-0.00063, 0.00029],
];

function toPcRing(r: Ring, s: Pt): [number, number][] {
  const out: [number, number][] = [];
  for (const p of r) {
    const q: [number, number] = [Math.round((p[0] + s[0]) * SCALE), Math.round((p[1] + s[1]) * SCALE)];
    const last = out[out.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < 3) return [];
  out.push([out[0][0], out[0][1]]);
  return out;
}

function toPcPoly(p: Poly, s: Pt): Polygon | null {
  const outer = toPcRing(p[0] ?? [], s);
  if (outer.length === 0) return null;
  const rings: Polygon = [outer];
  for (let i = 1; i < p.length; i++) {
    const h = toPcRing(p[i], s);
    if (h.length) rings.push(h);
  }
  return rings;
}

function toPc(m: MPoly, s: Pt): Polygon[] {
  const out: Polygon[] = [];
  for (const p of m) {
    const q = toPcPoly(p, s);
    if (q) out.push(q);
  }
  return out;
}

function fromPc(m: MultiPolygon, s: Pt): MPoly {
  const out: MPoly = [];
  for (const p of m) {
    const rings: Poly = p.map((r) => r.slice(0, r.length - 1).map((q): Pt => [q[0] / SCALE - s[0], q[1] / SCALE - s[1]])).filter((r) => r.length >= 3);
    if (rings.length) {
      const o = orientPoly(rings);
      if (polyArea(o) > 0) out.push(o);
    }
  }
  return out;
}

function run(op: (s: Pt) => MultiPolygon | null): MPoly {
  let message = 'clipping failed';
  for (const s of SHIFTS) {
    try {
      const r = op(s);
      return r ? fromPc(r, s) : [];
    } catch (e) {
      message = e instanceof Error ? e.message : message;
    }
  }
  throw new GeometryError(message);
}

export function union(...gs: MPoly[]): MPoly {
  return run((s) => {
    const parts = gs.map((g) => toPc(g, s)).filter((g) => g.length > 0);
    if (parts.length === 0) return null;
    const [first, ...rest] = parts;
    return pc.union(first, ...rest);
  });
}

export function intersect(a: MPoly, b: MPoly): MPoly {
  return run((s) => {
    const pa = toPc(a, s);
    const pb = toPc(b, s);
    if (!pa.length || !pb.length) return null;
    return pc.intersection(pa, pb);
  });
}

/** a minus every polygon in the clip list, in one sweep. */
export function difference(a: MPoly, clips: MPoly): MPoly {
  return run((s) => {
    const pa = toPc(a, s);
    if (!pa.length) return null;
    const pcs = clips.map((p) => toPcPoly(p, s)).filter((q): q is Polygon => q !== null);
    if (!pcs.length) return pc.union(pa);
    return pc.difference(pa, ...pcs);
  });
}

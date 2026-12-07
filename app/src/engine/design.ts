// Designs A to D (SPEC 15.F, 15.G, 16.3). Each is valid by construction: the ground plate is trimmed from
// the side farthest from the primary road (a cut parallel to it, found by bisection) until open space,
// planted share and the facade rule all pass, nothing above overhangs the ground plate, and the last floor
// is trimmed from the road side so the total lands on the cap. Every finished design is then re-checked
// by checks.ts; a design that still fails a row is reported as not valid rather than silently offered.

import { MODEL, RULES } from '../rules';
import { union, intersect } from './clip';
import type { Cap, Env } from './env';
import { areaHalfPlane, bboxOf, clipConvex, clipRingHalfPlane, convexHull, dot, isConvexPoly, leftNormal, mul, polyArea, add, sub } from './geom';
import type { MPoly, Poly, Pt, Ring } from './geom';
import { classify, facade, laneHullArea, requiredOpen } from './measure';
import { erode, followPiece, largestPiece, openPlate } from './morph';
import { areaR, areaUp, fmtInt, h1 } from './round';

const BIG = 1e5;
const BISECT = 40;

/** depth(p) = dot(p - origin, inward); the half-plane depth <= t as (normal, constant). */
function below(env: Env, t: number): { n: Pt; c: number } {
  return { n: env.inward, c: t + dot(env.inward, env.origin) };
}

function depthRange(env: Env, p: Poly): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of p[0]) {
    const d = dot(sub(v, env.origin), env.inward);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return [lo, hi];
}

function halfPlaneRing(n: Pt, c: number): Ring {
  const base = mul(n, c);
  const side = leftNormal(n);
  return [add(add(base, mul(side, -BIG)), mul(n, -BIG)), add(base, mul(side, -BIG)), add(base, mul(side, BIG)), add(add(base, mul(side, BIG)), mul(n, -BIG))].reverse();
}

/** p ∩ { dot(n, q) <= c }, the largest piece. */
function clipHalf(p: Poly, n: Pt, c: number): Poly | null {
  // One ring crossed by the line at most twice: the Sutherland-Hodgman result is already a simple polygon.
  if (isConvexPoly(p) || (p.length === 1 && lineCrossings(p[0], n, c) <= 2)) {
    const r = clipRingHalfPlane(p[0], n, c);
    return r.length >= 3 && polyArea([r]) > 1e-9 ? [r] : null;
  }
  const hp = halfPlaneRing(n, c);
  return largestPiece(intersect([p], [[hp.slice().reverse()]]));
}

function lineCrossings(r: Ring, n: Pt, c: number): number {
  let k = 0;
  for (let i = 0; i < r.length; i++) {
    const a = dot(n, r[i]) - c;
    const b = dot(n, r[(i + 1) % r.length]) - c;
    if ((a <= 0 && b > 0) || (a > 0 && b <= 0)) k++;
  }
  return k;
}

const clipBelow = (env: Env, p: Poly, t: number): Poly | null => {
  const h = below(env, t);
  return clipHalf(p, h.n, h.c);
};

/** Keep depth >= s. */
const clipAbove = (env: Env, p: Poly, s: number): Poly | null => {
  const h = below(env, s);
  return clipHalf(p, mul(h.n, -1), -h.c);
};

interface Rows {
  areas: number[];
  disp: number;
  exact: number;
  trimmedLast: boolean;
  /** True when the floor area cap, not the plates, ended the stack. */
  capped: boolean;
}

/** Fill floors from the ground until the cap; the last floor's target lands the displayed and exact totals on the cap. */
export function fillRows(potential: number[], cap: Cap, minPlate: number): Rows {
  const areas: number[] = [];
  let exact = 0;
  let disp = 0;
  for (const a of potential) {
    if (a < minPlate) break;
    if (exact + a <= cap.exact && disp + areaR(a) <= cap.disp) {
      areas.push(a);
      exact += a;
      disp += areaR(a);
      if (disp === cap.disp) return { areas, disp, exact, trimmedLast: false, capped: true };
      continue;
    }
    // Displayed total on the cap (rounds to the remaining whole sq m) without the exact total passing the legal cap.
    const target = Math.min(cap.exact - exact, cap.disp - disp + 0.49) - MODEL.checkTolerance;
    if (target >= minPlate) {
      areas.push(target);
      exact += target;
      disp += areaR(target);
      return { areas, disp, exact, trimmedLast: true, capped: true };
    }
    return { areas, disp, exact, trimmedLast: false, capped: true };
  }
  return { areas, disp, exact, trimmedLast: false, capped: false };
}

interface Candidate {
  /** Ground plate area, and an outline whose convex hull contains the ground plate (for the lane estimate). */
  area: number;
  outline: Ring | null;
  /** The ground plate itself, built only when the cheap checks pass (it needs a clipping call when non-convex). */
  ground: () => Poly | null;
  potential: number[];
}

function lazy(f: () => Poly | null): () => Poly | null {
  let done = false;
  let v: Poly | null = null;
  return () => {
    if (!done) {
      v = f();
      done = true;
    }
    return v;
  };
}

const fromPoly = (g: Poly | null, potential: number[]): Candidate => ({ area: g ? polyArea(g) : 0, outline: g ? g[0] : null, ground: () => g, potential });

/** Open space, planted share and facade for a candidate, on exact values with the displayed rounding applied. */
function candidateOk(env: Env, c: Candidate, cap: Cap, minPlate: number): boolean {
  if (!c.outline || c.area <= 0) return true;
  const rows = fillRows(c.potential, cap, minPlate);
  const m = rows.areas.length;
  if (m === 0) return true;
  const fmax = Math.max(...rows.areas);
  const cls = classify(m * env.input.floorHeight, rows.disp, areaR(fmax));
  const big = cls.highRise || cls.extraLarge;
  const req = requiredOpen(env, Math.max(rows.disp, rows.exact), Math.max(fmax, areaR(fmax)), big).value;
  const open = env.plotArea - c.area;
  if (open < req || areaR(open) < areaUp(req)) return false;
  const planted = big && !env.input.fireLanePlanted ? env.plotArea - laneHullArea([convexHull(c.outline)]) : open;
  const preq = env.zone.plantedShare * req;
  // Half a square metre in hand covers the polygon lane band, which is clipped to the plot.
  if (planted < preq + 0.5 || areaR(planted) < areaUp(preq)) return false;
  const g = c.ground();
  return g !== null && facade(env, g).pass;
}

/** Largest t (least trimmed) whose candidate passes; null when even a sliver fails or the plate is too small. */
function searchTrim(env: Env, evalAt: (t: number) => Candidate, range: [number, number], cap: Cap, minPlate: number, convex: boolean): number | null {
  const [lo0, hi0] = range;
  if (candidateOk(env, evalAt(hi0), cap, minPlate)) return hi0;
  let lo = lo0;
  let hi = hi0;
  // Non-convex plates need a clipping call per step; 20 steps still resolve the cut to well under a millimetre per 100 m.
  for (let i = 0, n = convex ? BISECT : BISECT / 2; i < n; i++) {
    const mid = (lo + hi) / 2;
    if (candidateOk(env, evalAt(mid), cap, minPlate)) lo = mid;
    else hi = mid;
  }
  return evalAt(lo).area >= minPlate ? lo : null;
}

/**
 * Smallest x in [lo, hi] with f(x) >= 0 for an increasing f with f(lo) < 0, by the Illinois variant of
 * regula falsi (a few evaluations instead of a long bisection), to within a centimetre. Null if f(hi) < 0.
 */
function smallestFeasible(f: (x: number) => number, lo0: number, hi0: number): number | null {
  let lo = lo0;
  let hi = hi0;
  let flo = f(lo);
  let fhi = f(hi);
  if (fhi < 0) return null;
  let side = 0;
  for (let i = 0; i < BISECT && hi - lo > MODEL.checkTolerance * 10; i++) {
    const x = Math.min(hi, Math.max(lo, (lo * fhi - hi * flo) / (fhi - flo)));
    const fx = f(x);
    if (fx >= 0) {
      hi = x;
      fhi = fx;
      if (side === 1) flo /= 2;
      side = 1;
    } else {
      lo = x;
      flo = fx;
      if (side === -1) fhi /= 2;
      side = -1;
    }
  }
  return hi;
}

/** Trim a plate from the road side to the target area. */
function trimFront(env: Env, p: Poly, target: number): Poly | null {
  let [lo, hi] = depthRange(env, p);
  const total = polyArea(p);
  if (target >= total) return p;
  for (let i = 0; i < BISECT * 2; i++) {
    const mid = (lo + hi) / 2;
    const h = below(env, mid);
    const kept = areaHalfPlane(p, mul(h.n, -1), -h.c);
    if (kept > target) lo = mid;
    else hi = mid;
  }
  return clipAbove(env, p, hi);
}

export interface Draft {
  floors: Poly[];
  gfaDisp: number;
  podiumFloors: number;
  /** What ended the stack: the floor area cap, or the plates (height slope, minimum plate, 23 m on the low-rise track). */
  limit: 'cap' | 'height' | null;
  notes: string[];
}

/** Stack plates: open each, follow the piece upward, stop under the minimum plate. Repeated plates are opened once. */
function cleanStack(plates: (Poly | null)[], minPlate: number): Poly[] {
  const out: Poly[] = [];
  const memo = new Map<Poly, MPoly>();
  for (const p of plates) {
    if (!p) break;
    const opened = memo.get(p) ?? openPlate([p]);
    memo.set(p, opened);
    const prev = out[out.length - 1];
    let piece = prev ? followPiece(opened, prev) : largestPiece(opened);
    // Nothing may overhang the floor below: non-convex openings are cut back to it.
    if (piece && prev && !(isConvexPoly(piece) && isConvexPoly(prev))) piece = largestPiece(intersect([piece], [prev]));
    if (!piece || polyArea(piece) < minPlate) break;
    out.push(piece);
  }
  return out;
}

/** ground ∩ slice, the piece inside the floor below. */
function cutTo(ground: Poly, slice: Poly, below: Poly): Poly | null {
  if (isConvexPoly(ground) && isConvexPoly(slice)) {
    const r = clipConvex(ground[0], slice[0]);
    return r.length >= 3 && polyArea([r]) > 0 ? [r] : null;
  }
  return followPiece(intersect([ground], [slice]), below);
}

/** Final floors from per-floor plates: fill to the cap, trimming the last floor from the road side. */
function finishFill(env: Env, plates: Poly[], cap: Cap, minPlate: number, notes: string[]): Draft {
  const rows = fillRows(plates.map(polyArea), cap, minPlate);
  const floors = plates.slice(0, rows.areas.length);
  if (rows.trimmedLast && floors.length) {
    const last = floors.length - 1;
    const t = trimFront(env, floors[last], rows.areas[last]);
    if (t && polyArea(t) >= minPlate) floors[last] = t;
    else floors.pop();
  }
  const leftover = cap.disp - floors.reduce((s, p) => s + areaR(polyArea(p)), 0);
  if (leftover > 0 && leftover < minPlate && floors.length === plates.length) notes.push(`The last ${leftover} sq m are below the minimum plate of ${minPlate} sq m and are left unbuilt.`);
  return { floors, gfaDisp: floors.reduce((s, p) => s + areaR(polyArea(p)), 0), podiumFloors: 0, limit: rows.capped ? 'cap' : 'height', notes };
}

/** A and C: every slice from the ground up, trimmed for open space, planted share and facade, to the cap. */
/** A design once its trim is found: build it with the rear cut moved back by `shift` metres (for re-check retries). */
export type Builder = (shift: number) => Draft | string;

export interface Prepared {
  build: Builder;
  /** Displayed floor area the trimmed stack reaches, before clean-up. */
  gfa: number;
}

export function fillDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const evalAt = (t: number): Candidate => {
    const h = below(env, t);
    const potential = slices.map((p) => areaHalfPlane(p, h.n, h.c));
    const outline = clipRingHalfPlane(slices[0][0], h.n, h.c);
    return { area: potential[0], outline: outline.length >= 3 ? outline : null, ground: lazy(() => clipBelow(env, slices[0], t)), potential };
  };
  const range = depthRange(env, slices[0]);
  const t0 = searchTrim(env, evalAt, range, cap, minPlate, slices.every(isConvexPoly));
  if (t0 === null) return 'Open space, planted share and the road-facing line leave no plate of the minimum size.';
  return { build: (shift) => buildFill(env, slices, cap, minPlate, range, t0 - shift), gfa: fillRows(evalAt(t0).potential, cap, minPlate).disp };
}

function buildFill(env: Env, slices: Poly[], cap: Cap, minPlate: number, range: [number, number], t: number): Draft | string {
  const notes: string[] = [];
  if (t < range[1] - MODEL.checkTolerance) notes.push(`Ground plate trimmed ${h1(range[1] - t)} m from the rear for open space, planting or the road-facing line.`);
  // The ground plate is opened; each floor above is that plate cut by its own slice (slices nest, so floors do).
  const ground = cleanStack([clipBelow(env, slices[0], t)], minPlate)[0];
  const plates: Poly[] = [];
  const memo = new Map<Poly, Poly | null>();
  for (const slice of slices) {
    if (!ground) break;
    if (!memo.has(slice)) memo.set(slice, plates.length === 0 ? ground : cutTo(ground, slice, plates[plates.length - 1]));
    const plate = memo.get(slice) ?? null;
    if (!plate || polyArea(plate) < minPlate) break;
    plates.push(plate);
  }
  if (!plates.length) return 'Open space, planted share and the road-facing line leave no plate of the minimum size.';
  return finishFill(env, plates, cap, minPlate, notes);
}

/** Swept podium: the tower plate pushed toward the road, inside the ground slice. */
function podiumOf(env: Env, ground: Poly, tower: Poly): Poly | null {
  const box = bboxOf(ground[0]);
  const reach = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) + MODEL.openingRadius;
  const v = mul(env.inward, -reach);
  if (isConvexPoly(tower) && isConvexPoly(ground)) {
    const hull = convexHull([...tower[0], ...tower[0].map((q) => add(q, v))]);
    const r = clipConvex(ground[0], hull);
    return r.length >= 3 ? [r] : null;
  }
  const quads: MPoly = tower[0].map((a, i, ring) => {
    const b = ring[(i + 1) % ring.length];
    return [[a, b, add(b, v), add(a, v)]];
  });
  const swept = union([tower], [tower.map((r) => r.map((q) => add(q, v)))], quads);
  return largestPiece(intersect(swept, [ground]));
}

/**
 * B: the slice at the level needed to reach the cap, on every floor. When that plate's road face is more
 * than 20 m from the road (or otherwise fails the facade rule) the lowest floor becomes a podium: the
 * tower plate swept forward to the setback line inside the ground slice (SPEC 16.3). One podium floor is
 * enough, because the facade rule is tested on the ground plate.
 */
export function slimDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const order = slices.map((p, k) => ({ n: k + 1, ub: (k + 1) * polyArea(p) })).sort((a, b) => b.ub - a.ub || b.n - a.n);
  let best: { n: number; t: number; podium: boolean; gfa: number } | null = null;
  for (const { n, ub } of order) {
    if (best && (best.gfa >= cap.disp ? ub < cap.disp : ub <= best.gfa)) continue;
    const tower = slices[n - 1];
    const range = depthRange(env, tower);
    for (const podium of [false, true]) {
      if (podium && n === 1) continue;
      const evalAt = (t: number): Candidate => {
        const tp = clipBelow(env, tower, t);
        if (!tp) return fromPoly(null, []);
        const at = polyArea(tp);
        if (!podium) return fromPoly(tp, Array.from({ length: n }, () => at));
        const g = podiumOf(env, slices[0], tp);
        return fromPoly(g, [g ? polyArea(g) : 0, ...Array.from({ length: n - 1 }, () => at)]);
      };
      const t = searchTrim(env, evalAt, range, cap, minPlate, isConvexPoly(tower) && isConvexPoly(slices[0]));
      if (t === null) continue;
      const gfa = fillRows(evalAt(t).potential, cap, minPlate).disp;
      const better = !best || (gfa >= cap.disp && best.gfa >= cap.disp ? n > best.n : gfa > best.gfa || (gfa === best.gfa && n > best.n));
      if (better) best = { n, t, podium, gfa };
      break;
    }
  }
  if (!best) return 'Open space, planted share and the road-facing line leave no plate of the minimum size.';
  const found = best;
  return { build: (shift) => buildSlim(env, slices, cap, minPlate, found, found.t - shift), gfa: found.gfa };
}

function buildSlim(env: Env, slices: Poly[], cap: Cap, minPlate: number, best: { n: number; podium: boolean }, t: number): Draft | string {
  const tower = clipBelow(env, slices[best.n - 1], t);
  if (!tower) return 'No floor plate of the minimum size fits.';
  const notes: string[] = [];
  const plates: (Poly | null)[] = Array.from({ length: best.n }, () => tower);
  if (best.podium) {
    plates[0] = podiumOf(env, slices[0], tower);
    notes.push(`The tower stands on a one-storey podium that reaches forward to the setback line, so the road-facing line is within ${RULES['B-FACADE'].params.maxDistance} m of the road.`);
  }
  const clean = cleanStack(plates, minPlate);
  if (!clean.length) return 'No floor plate of the minimum size fits.';
  const draft = finishFill(env, clean, cap, minPlate, notes);
  return { ...draft, podiumFloors: best.podium ? 1 : 0 };
}

/** D: C inset evenly until open space reaches max(40% of plot, C's open space + 10% of plot). */
export function insetDraft(env: Env, cFloors: Poly[], minPlate: number): Draft | string {
  if (!cFloors.length) return 'Design C is not available.';
  const groundC = polyArea(cFloors[0]);
  const target = Math.max(MODEL.openDesignPlotShare * env.plotArea, env.plotArea - groundC + MODEL.openDesignExtraShare * env.plotArea);
  const groundAt = (d: number): number => {
    const e = largestPiece(erode(cFloors[0], d));
    return e ? polyArea(e) : 0;
  };
  const gap = (d: number): number => env.plotArea - groundAt(d) - target;
  if (gap(0) >= 0) return { floors: cFloors, gfaDisp: cFloors.reduce((s, p) => s + areaR(polyArea(p)), 0), podiumFloors: 0, limit: null, notes: [] };
  const box = bboxOf(cFloors[0][0]);
  const hi = smallestFeasible(gap, 0, Math.max(box.maxX - box.minX, box.maxY - box.minY) / 2);
  if (hi === null) return 'Insetting C cannot reach the open space target.';
  const eroded = new Map<Poly, Poly | null>();
  const plates = cleanStack(
    cFloors.map((p) => {
      if (!eroded.has(p)) eroded.set(p, largestPiece(erode(p, hi)));
      return eroded.get(p) ?? null;
    }),
    minPlate,
  );
  if (!plates.length) return 'Insetting C to the open space target leaves no plate of the minimum size.';
  if (!facade(env, plates[0]).pass) return `Insetting C to leave ${fmtInt(areaUp(target))} sq m open breaks the road-facing line rule.`;
  return {
    floors: plates,
    gfaDisp: plates.reduce((s, p) => s + areaR(polyArea(p)), 0),
    podiumFloors: 0,
    limit: null,
    notes: [`Every plate of C inset by ${h1(hi)} m to leave at least ${fmtInt(areaUp(target))} sq m open.`],
  };
}

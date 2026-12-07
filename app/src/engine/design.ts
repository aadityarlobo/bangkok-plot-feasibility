// Designs A to D (SPEC 15.F, 15.G, 16.3). Each is valid by construction: the ground plate is trimmed from
// the side farthest from the primary road (a cut parallel to it, found by bisection) until open space,
// planted share and the facade rule all pass, nothing above overhangs the ground plate, and the last floor
// is trimmed from the road side so the total lands on the cap. Every finished design is then re-checked
// by checks.ts; a design that still fails a row after the retries in tracks.ts is not offered, with its reason.

import { MODEL, RULES } from '../rules';
import { intersect } from './clipper';
import type { Cap, Env } from './env';
import { areaHalfPlane, bboxOf, clipConvex, clipRingHalfPlane, convexHull, dot, isConvexPoly, leftNormal, mul, polyArea, ringSignedArea, add, sub } from './geom';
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

/** The same candidate for the same cut, built once (a search reads its final cut again). */
function memoAt(f: (t: number) => Candidate): (t: number) => Candidate {
  const seen = new Map<number, Candidate>();
  return (t) => {
    let c = seen.get(t);
    if (!c) {
      c = f(t);
      seen.set(t, c);
    }
    return c;
  };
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

/** What trims a ground plate from the rear. */
export type TrimCause = 'openSpace' | 'planted' | 'facade';

/** Open space, planted share and facade for a candidate, on exact values with the displayed rounding applied: the first that fails, or null. */
function candidateFail(env: Env, c: Candidate, cap: Cap, minPlate: number): TrimCause | null {
  if (!c.outline || c.area <= 0) return null;
  const rows = fillRows(c.potential, cap, minPlate);
  const m = rows.areas.length;
  if (m === 0) return null;
  const fmax = Math.max(...rows.areas);
  const cls = classify(m * env.input.floorHeight, rows.disp, areaR(fmax));
  const big = cls.highRise || cls.extraLarge;
  const req = requiredOpen(env, Math.max(rows.disp, rows.exact), Math.max(fmax, areaR(fmax)), big).value;
  const open = env.plotArea - c.area;
  if (open < req || areaR(open) < areaUp(req)) return 'openSpace';
  const planted = big && !env.input.fireLanePlanted ? env.plotArea - laneHullArea([convexHull(c.outline)]) : open;
  const preq = env.zone.plantedShare * req;
  // Half a square metre in hand covers the polygon lane band, which is clipped to the plot.
  if (planted < preq + 0.5 || areaR(planted) < areaUp(preq)) return 'planted';
  const g = c.ground();
  return g !== null && facade(env, g).pass ? null : 'facade';
}

interface Trim {
  t: number;
  /** Why the plate is cut back from its full depth, or null when it is not. */
  cause: TrimCause | null;
}

/** Largest t (least trimmed) whose candidate passes; null when even a sliver fails or the plate is too small. */
function searchTrim(env: Env, evalAt: (t: number) => Candidate, range: [number, number], cap: Cap, minPlate: number, convex: boolean): Trim | null {
  const [lo0, hi0] = range;
  const cause = candidateFail(env, evalAt(hi0), cap, minPlate);
  if (cause === null) return { t: hi0, cause: null };
  let lo = lo0;
  let hi = hi0;
  // Non-convex plates need a clipping call per step; 20 steps still resolve the cut to well under a millimetre per 100 m.
  for (let i = 0, n = convex ? BISECT : BISECT / 2; i < n; i++) {
    const mid = (lo + hi) / 2;
    if (candidateFail(env, evalAt(mid), cap, minPlate) === null) lo = mid;
    else hi = mid;
  }
  if (evalAt(lo).area < minPlate) return null;
  // The rule that stops the plate is the one that fails just past the cut found, not the first to fail at full
  // depth: a plate may fail planting at full depth and, once cut back, be stopped by the road-facing line.
  return { t: lo, cause: candidateFail(env, evalAt(hi), cap, minPlate) ?? cause };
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

/** Why the slices a design is built from run out before the cap. */
export interface StackEnd {
  end: 'slope' | 'lowriseCeiling' | 'setbacks';
  rule: string;
  /** B: one plate on every floor, so the slope sets the plate and the height together. */
  constantPlate?: boolean;
}

/** What stopped a design, as the drafts know it; checks.ts turns it into the shown limit. */
export interface Stop {
  /** The floor area cap ended the stack. */
  capped: boolean;
  /** With the cap reached, the remainder too small for another floor (whole sq m), else 0. */
  shortOfCap: number;
  /** The ground plate was cut back from the rear, and why. */
  trim: TrimCause | null;
  /** What ended the stack when the cap did not. */
  end: StackEnd | null;
  /** D: open space kept by choice. */
  choice: boolean;
}

export interface Draft {
  floors: Poly[];
  gfaDisp: number;
  podiumFloors: number;
  stop: Stop | null;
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
function finishFill(env: Env, plates: Poly[], cap: Cap, minPlate: number, notes: string[], trim: TrimCause | null, end: StackEnd): Draft {
  const rows = fillRows(plates.map(polyArea), cap, minPlate);
  const floors = plates.slice(0, rows.areas.length);
  if (rows.trimmedLast && floors.length) {
    const last = floors.length - 1;
    const t = trimFront(env, floors[last], rows.areas[last]);
    if (t && polyArea(t) >= minPlate) floors[last] = t;
    else floors.pop();
  }
  const gfaDisp = floors.reduce((s, p) => s + areaR(polyArea(p)), 0);
  const leftover = cap.disp - gfaDisp;
  const short = rows.capped && !rows.trimmedLast && leftover >= 1 && leftover < minPlate ? leftover : 0;
  if (short > 0) notes.push(`The last ${fmtInt(short)} sq m below the cap are less than the minimum plate of ${minPlate} sq m and are left unbuilt.`);
  return { floors, gfaDisp, podiumFloors: 0, stop: { capped: rows.capped, shortOfCap: short, trim, end: rows.capped ? null : end, choice: false }, notes };
}

/** A and C: every slice from the ground up, trimmed for open space, planted share and facade, to the cap. */
/** A design once its trim is found: build it with the rear cut moved back by `shift` metres (for re-check retries). */
export type Builder = (shift: number) => Draft | string;

export interface Prepared {
  build: Builder;
  /** Displayed floor area the trimmed stack reaches, before clean-up. */
  gfa: number;
  /** Depth range of the plate and the cut found, so a failed re-check can search further back. */
  range: [number, number] | null;
  t: number;
}

/** Plain words for what trims a plate, for notes and sentences. */
export const TRIM_WORDS: Record<TrimCause, string> = {
  openSpace: 'open space',
  planted: 'planted ground',
  facade: 'the road-facing line rule',
};

export function fillDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number, end: StackEnd): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const evalAt = memoAt((t: number): Candidate => {
    const h = below(env, t);
    const potential = slices.map((p) => areaHalfPlane(p, h.n, h.c));
    const outline = clipRingHalfPlane(slices[0][0], h.n, h.c);
    return { area: potential[0], outline: outline.length >= 3 ? outline : null, ground: lazy(() => clipBelow(env, slices[0], t)), potential };
  });
  const range = depthRange(env, slices[0]);
  const found = searchTrim(env, evalAt, range, cap, minPlate, slices.every(isConvexPoly));
  if (found === null) return 'Open space, planted share and the road-facing line leave no plate of the minimum size.';
  return {
    build: (shift) => buildFill(env, slices, cap, minPlate, range, found.t - shift, found.cause, end),
    gfa: fillRows(evalAt(found.t).potential, cap, minPlate).disp,
    range,
    t: found.t,
  };
}

function buildFill(env: Env, slices: Poly[], cap: Cap, minPlate: number, range: [number, number], t: number, cause: TrimCause | null, end: StackEnd): Draft | string {
  const notes: string[] = [];
  const trimmed = t < range[1] - MODEL.checkTolerance;
  const trim = trimmed ? (cause ?? 'facade') : null;
  if (trim) notes.push(`Ground plate trimmed ${h1(range[1] - t)} m from the rear for ${TRIM_WORDS[trim]}.`);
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
  return finishFill(env, plates, cap, minPlate, notes, trim, end);
}

/**
 * Swept podium: the tower plate pushed toward the road, inside the ground slice. The tower lies inside the
 * ground slice and is pushed farther than the slice is deep, so within the slice the swept plate is exactly
 * the region on the road side of the tower's deepest outline: on each line across the plot running toward
 * the road, everything up to the tower's deepest point on that line. That outline (the "skyline") changes
 * only at the tower's corners, because a simple outline's edges never cross, so it is built directly and cut
 * to the slice in one clipping call instead of a union of one long quad per edge.
 */
function podiumOf(env: Env, ground: Poly, tower: Poly): Poly | null {
  const box = bboxOf(ground[0]);
  const reach = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) + MODEL.openingRadius;
  const v = mul(env.inward, -reach);
  if (isConvexPoly(tower) && isConvexPoly(ground)) {
    const hull = convexHull([...tower[0], ...tower[0].map((q) => add(q, v))]);
    const r = clipConvex(ground[0], hull);
    return r.length >= 3 ? [r] : null;
  }
  const piece = largestPiece(intersect([[skyline(env, tower, reach)]], [ground]));
  // Where the tower's outline runs along the slice's edge the cut leaves corners a fraction of a millimetre
  // off a straight line; drop them so a straight podium edge stays straight (and a convex podium convex).
  return piece ? piece.map((r) => dropCollinear(r, MODEL.snap)) : null;
}

/** Remove vertices closer than tol to the line through their neighbours (repeated until none is left). */
function dropCollinear(r: Ring, tol: number): Ring {
  let ring = r;
  for (let changed = true; changed && ring.length > 3; ) {
    changed = false;
    for (let i = 0; i < ring.length && ring.length > 3; i++) {
      const a = ring[(i + ring.length - 1) % ring.length];
      const b = ring[(i + 1) % ring.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 0 && Math.abs((b[0] - a[0]) * (ring[i][1] - a[1]) - (b[1] - a[1]) * (ring[i][0] - a[0])) / l < tol) {
        ring = ring.filter((_, k) => k !== i);
        changed = true;
      }
    }
  }
  return ring;
}

/** The region of points whose depth is at most the tower's deepest depth on their cross line (see podiumOf). */
function skyline(env: Env, tower: Poly, reach: number): Ring {
  const side = leftNormal(env.inward);
  const toUV = (p: Pt): Pt => [dot(sub(p, env.origin), side), dot(sub(p, env.origin), env.inward)];
  const fromUV = (q: Pt): Pt => add(env.origin, add(mul(side, q[0]), mul(env.inward, q[1])));
  const segs: [Pt, Pt][] = [];
  for (const r of tower) {
    const uv = r.map(toUV);
    for (let i = 0; i < uv.length; i++) {
      const a = uv[i];
      const b = uv[(i + 1) % uv.length];
      if (Math.abs(a[0] - b[0]) > 1e-12) segs.push(a[0] < b[0] ? [a, b] : [b, a]);
    }
  }
  const xs = [...new Set(tower.flatMap((r) => r.map((p) => toUV(p)[0])))].sort((p, q) => p - q);
  let lowV = Infinity;
  for (const r of tower) for (const p of r) lowV = Math.min(lowV, toUV(p)[1]);
  const at = (s: [Pt, Pt], x: number): number => s[0][1] + ((s[1][1] - s[0][1]) * (x - s[0][0])) / (s[1][0] - s[0][0]);
  const top: Pt[] = [];
  for (let j = 0; j + 1 < xs.length; j++) {
    const x0 = xs[j];
    const x1 = xs[j + 1];
    if (x1 - x0 < 1e-12) continue;
    const xm = (x0 + x1) / 2;
    let best: [Pt, Pt] | null = null;
    let bestY = -Infinity;
    for (const s of segs) {
      if (s[0][0] > xm || s[1][0] < xm) continue;
      const y = at(s, xm);
      if (y > bestY) {
        bestY = y;
        best = s;
      }
    }
    if (!best) continue;
    top.push([x0, at(best, x0)], [x1, at(best, x1)]);
  }
  const floor = lowV - reach;
  const ring: Pt[] = [];
  for (const p of top) {
    const last = ring[ring.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > 1e-12 || Math.abs(last[1] - p[1]) > 1e-12) ring.push(p);
  }
  // Depth grows inward, so the region "up to the deepest point" lies below the top chain in (u, depth).
  // Counter-clockwise in (u, depth): bottom left to bottom right, then the top chain from right to left.
  const out: Pt[] = [[xs[0], floor], [xs[xs.length - 1], floor], ...ring.slice().reverse()];
  const world = out.map(fromUV);
  return ringSignedArea(world) >= 0 ? world : world.reverse();
}

/**
 * B, the straight tower: one plate on every floor, the slice at the level needed to reach the cap (or, where the
 * cap cannot be reached, the level whose plate times its floors holds the most). When that plate's road face is more
 * than 20 m from the road (or otherwise fails the facade rule) the lowest floor becomes a podium: the
 * tower plate swept forward to the setback line inside the ground slice (SPEC 16.3). One podium floor is
 * enough, because the facade rule is tested on the ground plate.
 */
export function slimDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const order = slices.map((p, k) => ({ n: k + 1, ub: (k + 1) * polyArea(p) })).sort((a, b) => b.ub - a.ub || b.n - a.n);
  type Best = { n: number; t: number; podium: boolean; gfa: number; cause: TrimCause | null; range: [number, number] };
  const groundConvex = isConvexPoly(slices[0]);
  /** Search the plate at level n (without, then with, a podium); returns it if it beats the best so far, else the best. */
  const tryLevel = (n: number, best: Best | null): Best | null => {
    const tower = slices[n - 1];
    const range = depthRange(env, tower);
    for (const podium of [false, true]) {
      if (podium && n === 1) continue;
      const evalAt = memoAt((t: number): Candidate => {
        const tp = clipBelow(env, tower, t);
        if (!tp) return fromPoly(null, []);
        const at = polyArea(tp);
        if (!podium) return fromPoly(tp, Array.from({ length: n }, () => at));
        const g = podiumOf(env, slices[0], tp);
        return fromPoly(g, [g ? polyArea(g) : 0, ...Array.from({ length: n - 1 }, () => at)]);
      });
      const found = searchTrim(env, evalAt, range, cap, minPlate, isConvexPoly(tower) && groundConvex);
      if (found === null) continue;
      const gfa = fillRows(evalAt(found.t).potential, cap, minPlate).disp;
      const better = !best || (gfa >= cap.disp && best.gfa >= cap.disp ? n > best.n : gfa > best.gfa || (gfa === best.gfa && n > best.n));
      return better ? { n, t: found.t, podium, gfa, cause: found.cause, range } : best;
    }
    return best;
  };
  /** The best level, leaving out levels whose plate did not survive the clean-up when built. */
  const choose = (skip: ReadonlySet<number>): Best | null => {
    const levels = order.filter((c) => !skip.has(c.n));
    let best: Best | null = null;
    let i = 0;
    for (; i < levels.length; i++) {
      if (best && best.gfa >= cap.disp) break;
      if (best && levels[i].ub <= best.gfa) continue;
      best = tryLevel(levels[i].n, best);
    }
    // Once a plate reaches the cap, only a taller tower that also reaches it can replace it, and which one wins
    // does not depend on the order tried: so the rest are tried tallest first and the first to reach the cap wins.
    if (best && best.gfa >= cap.disp) {
      const atCap = best;
      const rest = levels.slice(i).filter((c) => c.ub >= cap.disp && c.n > atCap.n).sort((a, b) => b.n - a.n);
      for (const c of rest) {
        best = tryLevel(c.n, atCap);
        if (best !== atCap) break;
      }
    }
    return best;
  };
  // The search measures the trimmed plate before the clean-up that removes parts narrower than the minimum
  // width; a level whose trimmed plate then falls apart (an L whose arm the height slope narrows below 8 m)
  // is left out and the next best level is used, so the straight tower is not refused while a plate fits.
  const skip = new Set<number>();
  let why: string | null = null;
  for (let guard = 0; guard <= order.length; guard++) {
    const found = choose(skip);
    if (!found) break;
    const first = buildSlim(env, slices, cap, minPlate, found, found.t);
    if (typeof first === 'string') {
      why = why ?? first;
      skip.add(found.n);
      continue;
    }
    return { build: (shift) => (shift === 0 ? first : buildSlim(env, slices, cap, minPlate, found, found.t - shift)), gfa: found.gfa, range: found.range, t: found.t };
  }
  return why ?? 'Open space, planted share and the road-facing line leave no plate of the minimum size.';
}

function buildSlim(env: Env, slices: Poly[], cap: Cap, minPlate: number, best: { n: number; podium: boolean; cause: TrimCause | null; range: [number, number] }, t: number): Draft | string {
  const tower = clipBelow(env, slices[best.n - 1], t);
  if (!tower) return 'No floor plate of the minimum size fits.';
  const notes: string[] = [];
  const plates: (Poly | null)[] = Array.from({ length: best.n }, () => tower);
  if (best.podium) {
    plates[0] = podiumOf(env, slices[0], tower);
    notes.push(`The tower stands on a one-storey podium that reaches forward to the setback line, so the road-facing line is within ${RULES['B-FACADE'].params.maxDistance} m of the road.`);
  }
  const clean = cleanStack(plates, minPlate);
  if (!clean.length) {
    const first = plates[0] ? largestPiece(openPlate([plates[0]])) : null;
    const left = first ? areaR(polyArea(first)) : 0;
    return `Trimmed to meet the rules, the straight tower plate keeps only ${fmtInt(left)} sq m in parts at least ${2 * MODEL.openingRadius} m wide, under the ${minPlate} sq m minimum.`;
  }
  const trim = t < best.range[1] - MODEL.checkTolerance ? (best.cause ?? 'facade') : null;
  const draft = finishFill(env, clean, cap, minPlate, notes, trim, { end: 'slope', rule: 'B-HEIGHT', constantPlate: true });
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
  const choice: Stop = { capped: false, shortOfCap: 0, trim: null, end: null, choice: true };
  if (gap(0) >= 0) return { floors: cFloors, gfaDisp: cFloors.reduce((s, p) => s + areaR(polyArea(p)), 0), podiumFloors: 0, stop: choice, notes: [] };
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
    stop: choice,
    notes: [`Every plate of C inset by ${h1(hi)} m to leave at least ${fmtInt(areaUp(target))} sq m open.`],
  };
}

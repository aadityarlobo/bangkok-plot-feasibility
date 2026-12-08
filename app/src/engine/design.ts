// Designs A to D (SPEC 15.F, 15.G, 16.3). Each is valid by construction: the ground plate is trimmed from
// the side farthest from the primary road (a cut parallel to it, found by bisection) until open space,
// planted share and the facade rule all pass, nothing above overhangs the ground plate, and the last floor
// is trimmed from the road side so the total lands on the cap. C and D, where the floor area limit is reached,
// take the most floors that reach it on the smallest plate (fillDraft with spreadTo); D also keeps extra open
// ground (keep). B stands on a small base where the road-facing line needs one. Every finished design is then
// re-checked by checks.ts; a design that still fails a row after the retries in tracks.ts is not offered, with its reason.

import { MODEL, RULES } from '../rules';
import { intersect, union } from './clipper';
import type { Cap, Env } from './env';
import { areaHalfPlane, bboxOf, clipConvex, clipRingHalfPlane, convexHull, dot, interiorPoint, isConvexPoly, leftNormal, mul, pointInPoly, polyArea, ringPerimeter, ringSignedArea, add, sub } from './geom';
import type { MPoly, Poly, Pt, Ring } from './geom';
import { classify, facade, laneHullArea, requiredOpen } from './measure';
import { followPiece, largestPiece, openingRadiusFor, openPlate } from './morph';
import { areaR, areaUp, fmtInt, fmtM1, fmtPct, h1 } from './round';
import { litArea, shrunkBelow, usableOf } from './sellable';

const BIG = 1e5;
const BISECT = 40;
/** Tries for the smallest plate that still reaches the floor area limit (each a fifth of a sq m a floor apart). */
const SPREAD_TRIES = 64;
/** B's small base, widened by this factor plus this many metres a try when the clean-up costs the road-facing line. */
const BASE_WIDEN = 1.1;
const BASE_WIDEN_MIN = 0.25;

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

/** A rule the plate search applies: the three that trim every design, and D's extra open ground. */
type SearchRule = TrimCause | 'keep';

export interface FillOpts {
  /** D: the open ground the design keeps by choice, for a floor area and largest floor (sq m, exact). */
  keep?: (gfa: number, fmax: number) => number;
  /** D: the plate never goes deeper than this cut (C's cut for the same floors, so D never covers more ground). */
  hi?: number;
  /**
   * C and D when the floor area limit is reached: the smallest plate whose floors still reach this displayed
   * total, so the same floor area stands on more floors and less ground.
   */
  spreadTo?: number;
  /** Name the rules that leave no plate when none fits (several more searches); otherwise a short placeholder. */
  explain?: boolean;
}

interface SearchOpts {
  keep?: FillOpts['keep'];
  /** Only these rules are applied (to find which rule alone leaves no plate). */
  only?: ReadonlySet<SearchRule>;
}

/** Open space, planted share and facade for a candidate, on exact values with the displayed rounding applied: the first that fails, or null. */
function candidateFail(env: Env, c: Candidate, cap: Cap, minPlate: number, opts: SearchOpts = {}): TrimCause | null {
  if (!c.outline || c.area <= 0) return null;
  const on = (r: SearchRule): boolean => !opts.only || opts.only.has(r);
  const rows = fillRows(c.potential, cap, minPlate);
  const m = rows.areas.length;
  if (m === 0) return null;
  const fmax = Math.max(...rows.areas);
  const cls = classify(m * env.input.floorHeight, rows.disp, areaR(fmax));
  const big = cls.highRise || cls.extraLarge;
  const gfa = Math.max(rows.disp, rows.exact);
  const req = requiredOpen(env, gfa, Math.max(fmax, areaR(fmax)), big).value;
  const open = env.plotArea - c.area;
  if (on('openSpace') && (open < req || areaR(open) < areaUp(req))) return 'openSpace';
  if (opts.keep && on('keep')) {
    const keep = opts.keep(gfa, Math.max(fmax, areaR(fmax)));
    if (open < keep || areaR(open) < areaUp(keep)) return 'openSpace';
  }
  if (on('planted')) {
    const planted = big && !env.input.fireLanePlanted ? env.plotArea - laneHullArea([convexHull(c.outline)]) : open;
    const preq = env.zone.plantedShare * req;
    // Half a square metre in hand covers the polygon lane band, which is clipped to the plot.
    if (planted < preq + 0.5 || areaR(planted) < areaUp(preq)) return 'planted';
  }
  if (!on('facade')) return null;
  const g = c.ground();
  return g !== null && facade(env, g).pass ? null : 'facade';
}

/** The rules a refusal can name, in the order they are named. */
const NO_PLATE_ORDER: SearchRule[] = ['keep', 'openSpace', 'planted', 'facade'];
const NO_PLATE_WORDS: Record<SearchRule, string> = {
  keep: 'the extra open ground this design keeps',
  openSpace: 'the open space rule',
  planted: 'the planted ground rule',
  facade: 'the road-facing line rule',
};

/**
 * Why no plate fits, naming only the rules that leave none: each rule is tested alone, then in pairs, then
 * all together, and the first (smallest) set that leaves no plate is named. `noPlate(only)` runs the search
 * with only those rules applied and says whether it found no plate.
 */
function noPlateReason(rules: SearchRule[], noPlate: (only: ReadonlySet<SearchRule>) => boolean, minPlate: number): string {
  const live = NO_PLATE_ORDER.filter((r) => rules.includes(r));
  const sets: SearchRule[][] = [...live.map((r) => [r]), ...live.flatMap((r, i) => live.slice(i + 1).map((q) => [r, q])), live];
  const found = sets.find((s) => s.length > 0 && noPlate(new Set(s)));
  const size = `${fmtInt(minPlate)} sq m`;
  const facadeWhy = ` The face toward the road must be longer than 1/${RULES['B-FACADE'].params.perimeterDivisor} of the plate's perimeter and within ${RULES['B-FACADE'].params.maxDistance} m of the road.`;
  if (!found) return `No floor plate of at least ${size} meets open space, planted ground and the road-facing line together.`;
  const tail = found.includes('facade') ? facadeWhy : '';
  if (found.length === 1) return `${capitalise(NO_PLATE_WORDS[found[0]])} leaves no floor plate of at least ${size}.${tail}`;
  const names = found.map((r) => NO_PLATE_WORDS[r]);
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Together, ${list} leave no floor plate of at least ${size}; no one of them does alone.${tail}`;
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Plain words for a plate that the clean-up (no part under 8 m wide) leaves under the minimum. */
const cleanedAway = (minPlate: number): string => `Trimmed to meet the rules, the plate keeps less than ${fmtInt(minPlate)} sq m in parts at least ${2 * openingRadiusFor(minPlate)} m wide.`;

interface Trim {
  t: number;
  /** Why the plate is cut back from its full depth, or null when it is not. */
  cause: TrimCause | null;
}

/** Largest t (least trimmed) whose candidate passes; null when even a sliver fails or the plate is too small. */
function searchTrim(env: Env, evalAt: (t: number) => Candidate, range: [number, number], cap: Cap, minPlate: number, convex: boolean, opts: SearchOpts = {}, steps?: number): Trim | null {
  const [lo0, hi0] = range;
  const cause = candidateFail(env, evalAt(hi0), cap, minPlate, opts);
  if (cause === null) return { t: hi0, cause: null };
  let lo = lo0;
  let hi = hi0;
  // Non-convex plates need a clipping call per step; 20 steps still resolve the cut to well under a millimetre per 100 m.
  for (let i = 0, n = steps ?? (convex ? BISECT : BISECT / 2); i < n; i++) {
    const mid = (lo + hi) / 2;
    if (candidateFail(env, evalAt(mid), cap, minPlate, opts) === null) lo = mid;
    else hi = mid;
  }
  if (evalAt(lo).area < minPlate) return null;
  // The rule that stops the plate is the one that fails just past the cut found, not the first to fail at full
  // depth: a plate may fail planting at full depth and, once cut back, be stopped by the road-facing line.
  return { t: lo, cause: candidateFail(env, evalAt(hi), cap, minPlate, opts) ?? cause };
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
  /** C and D: the floor area limit is reached on the most floors that reach it, with the smallest plates. */
  spread?: boolean;
  /** Under "Most sellable area": chosen over the design with the most floor area for its sellable area. */
  aim?: boolean;
  /** B: floor area its small base gives up against a base as wide as the allowed ground (sq m, shown), when that base would reach the cap. */
  smallBase?: number;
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
    const opened = memo.get(p) ?? openPlate([p], openingRadiusFor(minPlate));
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
  /** B: the same design on today's full-width base, tried when the small base fails a row of the checklist. */
  fallback?: Builder;
  /** Displayed floor area the trimmed stack reaches, before clean-up. */
  gfa: number;
  /** Depth range of the plate and the cut found, so a failed re-check can search further back. */
  range: [number, number] | null;
  t: number;
  /** The floor area cap ends the fill (on the areas the search measures). */
  capped?: boolean;
}

/** Plain words for what trims a plate, for notes and sentences. */
export const TRIM_WORDS: Record<TrimCause, string> = {
  openSpace: 'open space',
  planted: 'planted ground',
  facade: 'the road-facing line rule',
};

/** fillDraft with `explain: false`: no plate fits (call again with `explain` to name the rules). */
export const NO_PLATE = 'No floor plate of the minimum size meets the rules.';
/** fillDraft with `spreadTo`: the total is not the floor area limit, so the usual fill on these floors stands. */
export const SPREAD_UNCAPPED = 'The floor area limit is not reached on this many floors.';
/** fillDraft with `spreadTo`: no smaller plate reaches the total on exactly these floors and passes the rules. */
const SPREAD_NO = 'No smaller plate reaches the same floor area on this many floors.';

/**
 * A and C (and D, with `keep`): every slice from the ground up, the ground plate cut from the rear for open space,
 * planted share and facade, filled to the cap. With `spreadTo`, the plate is the smallest whose floors still reach
 * that total (null when this stack cannot: too few floors, a plate under the minimum, or a rule fails there).
 */
export function fillDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number, end: StackEnd, opts: FillOpts = {}): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const evalAt = memoAt((t: number): Candidate => {
    const h = below(env, t);
    const potential = slices.map((p) => areaHalfPlane(p, h.n, h.c));
    const outline = clipRingHalfPlane(slices[0][0], h.n, h.c);
    return { area: potential[0], outline: outline.length >= 3 ? outline : null, ground: lazy(() => clipBelow(env, slices[0], t)), potential };
  });
  const range = depthRange(env, slices[0]);
  const convex = slices.every(isConvexPoly);
  const search: SearchOpts = { keep: opts.keep };
  let top = Math.min(range[1], opts.hi ?? Infinity);
  if (opts.keep) {
    // The extra open ground alone, on areas only (no clipping): the deepest cut that keeps it bounds the search.
    const keeps = (t: number): boolean => {
      const c = evalAt(t);
      const rows = fillRows(c.potential, cap, minPlate);
      const fmax = rows.areas.length ? Math.max(...rows.areas) : 0;
      const k = opts.keep!(Math.max(rows.disp, rows.exact), Math.max(fmax, areaR(fmax)));
      const open = env.plotArea - c.area;
      return open >= k && areaR(open) >= areaUp(k);
    };
    if (!keeps(top)) {
      let lo = range[0];
      let hi = top;
      for (let i = 0; i < BISECT; i++) {
        const mid = (lo + hi) / 2;
        if (keeps(mid)) lo = mid;
        else hi = mid;
      }
      top = lo;
    }
  }
  const refuse = (): string => {
    if (opts.explain === false) return NO_PLATE;
    const full: [number, number] = [range[0], Math.min(range[1], opts.hi ?? Infinity)];
    return noPlateReason(opts.keep ? ['keep', 'openSpace', 'planted', 'facade'] : ['openSpace', 'planted', 'facade'], (only) => searchTrim(env, evalAt, full, cap, minPlate, convex, { ...search, only }) === null, minPlate);
  };
  if (top <= range[0] || evalAt(top).area < minPlate) return refuse();
  const found = searchTrim(env, evalAt, [range[0], top], cap, minPlate, convex, search);
  if (found === null) return refuse();
  const reached = fillRows(evalAt(found.t).potential, cap, minPlate);
  const choice = opts.keep !== undefined;
  if (opts.spreadTo !== undefined) {
    // Every slice used and the target reached: find the smallest cut that still reaches it. The exact total
    // grows steadily with the cut, but the shown total (each floor to the nearest sq m, never past the exact cap)
    // can fall a few sq m short of it; so the cut where the exact floors first hold the limit is found by
    // bisection, then moved back by a fifth of a sq m a floor at a time until the shown total reaches it too.
    if (!reached.capped) return SPREAD_UNCAPPED;
    const total = (t: number): number => evalAt(t).potential.reduce((s, a) => s + a, 0);
    let lo = range[0];
    let hi = found.t;
    for (let i = 0; i < BISECT; i++) {
      const mid = (lo + hi) / 2;
      if (total(mid) >= cap.exact - MODEL.checkTolerance) hi = mid;
      else lo = mid;
    }
    // Ground plate area gained per metre of cut, measured between this cut and the full plate (areas only).
    const span = Math.min(0.5, found.t - hi);
    const perFloor = span > 1e-6 ? Math.max(1e-6, (evalAt(hi + span).potential[0] - evalAt(hi).potential[0]) / span) : 1;
    const step = 0.2 / perFloor;
    const mode: FillMode = { choice, keep: opts.keep, spread: true };
    const short = (d: Draft | string): number => (typeof d === 'string' ? opts.spreadTo! : opts.spreadTo! - d.gfaDisp);
    const fits = (d: Draft | string): d is Draft => typeof d !== 'string' && short(d) <= 0 && d.floors.length === slices.length;
    let t = hi;
    let draft: Draft | string = 'not built';
    // Each try builds the plates (the clean-up drops parts narrower than 8 m, which the areas above do not see).
    // A shortfall beyond rounding moves the cut back by the area it lacks; rounding is settled in small steps.
    for (let i = 0; i < SPREAD_TRIES && t <= found.t; i++) {
      const r = fillRows(evalAt(t).potential, cap, minPlate);
      if (r.capped && r.disp >= opts.spreadTo) {
        draft = buildFill(env, slices, cap, minPlate, range, t, null, end, mode);
        if (fits(draft)) break;
        if (short(draft) > slices.length) {
          t += Math.max(step, short(draft) / (perFloor * slices.length));
          continue;
        }
      }
      t += step;
    }
    if (!fits(draft)) return SPREAD_NO;
    if (candidateFail(env, evalAt(t), cap, minPlate, search) !== null) return SPREAD_NO;
    const built = draft;
    return { build: () => built, gfa: opts.spreadTo, range: null, t };
  }
  return {
    build: (shift) => buildFill(env, slices, cap, minPlate, range, found.t - shift, found.cause, end, { choice, keep: opts.keep, spread: false }),
    gfa: reached.disp,
    capped: reached.capped,
    range,
    t: found.t,
  };
}

interface FillMode {
  /** D: the open ground is kept by choice. */
  choice: boolean;
  keep?: FillOpts['keep'];
  /** The plate is the smallest whose floors reach the limit (C and D, see fillDraft). */
  spread: boolean;
  /** Under "Most sellable area": the cut was chosen for sellable area, not trimmed by a rule. */
  aim?: boolean;
}

function buildFill(env: Env, slices: Poly[], cap: Cap, minPlate: number, range: [number, number], t: number, cause: TrimCause | null, end: StackEnd, mode: FillMode = { choice: false, spread: false }): Draft | string {
  const notes: string[] = [];
  const trimmed = t < range[1] - MODEL.checkTolerance;
  const trim = trimmed && !mode.spread && !mode.choice && !mode.aim ? (cause ?? 'facade') : null;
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
  if (!plates.length) return cleanedAway(minPlate);
  const draft = finishFill(env, plates, cap, minPlate, notes, trim, end);
  const n = draft.floors.length;
  if (mode.choice && mode.keep && n) {
    const areas = draft.floors.map(polyArea);
    const keep = mode.keep(Math.max(draft.gfaDisp, areas.reduce((s, a) => s + a, 0)), Math.max(...areas));
    notes.push(`Keeps at least ${fmtInt(areaUp(keep))} sq m open: ${fmtPct(MODEL.openDesignExtraShare)} of the plot more than the rules ask, and never less than ${fmtPct(MODEL.openDesignPlotShare)} of the plot.`);
  }
  if (mode.spread && n) notes.push(`The same floor area on fewer floors would need larger plates. This design uses ${n} floors of about ${fmtInt(areaR(polyArea(draft.floors[0])))} sq m to leave more ground open.`);
  return draft.stop ? { ...draft, stop: { ...draft.stop, choice: mode.choice, spread: mode.spread && draft.stop.capped } } : draft;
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
/** The rule search of one straight tower level and base choice, kept so the sellable search reuses it. */
export interface LevelTrim {
  t: number;
  cause: TrimCause | null;
  /** The lowest floor's area at that cut (the base, when there is one). */
  base: number;
}
export type LevelTrims = Map<string, LevelTrim | null>;

export function slimDraft(env: Env, slices: Poly[], cap: Cap, minPlate: number, trims: LevelTrims = new Map()): Prepared | string {
  if (!slices.length) return 'No floor plate of the minimum size fits.';
  const order = slices.map((p, k) => ({ n: k + 1, ub: (k + 1) * polyArea(p) })).sort((a, b) => b.ub - a.ub || b.n - a.n);
  type Best = { n: number; t: number; podium: boolean; gfa: number; cause: TrimCause | null; range: [number, number] };
  const groundConvex = isConvexPoly(slices[0]);
  /**
   * Floor area of a level (and base choice) as built, where the clean-up that removes parts narrower than the
   * minimum width left less than the search measured: the level is then judged on what is built.
   */
  const asBuilt = new Map<string, number>();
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
        const g = searchBase(env, slices[0], tp);
        return fromPoly(g, [g ? polyArea(g) : 0, ...Array.from({ length: n - 1 }, () => at)]);
      });
      const found = searchTrim(env, evalAt, range, cap, minPlate, isConvexPoly(tower) && groundConvex);
      trims.set(`${n}:${podium}`, found ? { t: found.t, cause: found.cause, base: evalAt(found.t).potential[0] ?? 0 } : null);
      if (found === null) continue;
      const gfa = Math.min(fillRows(evalAt(found.t).potential, cap, minPlate).disp, asBuilt.get(`${n}:${podium}`) ?? Infinity);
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
  // Where the cap cannot be reached (B holds the most it can), a level whose plate the clean-up only shrinks is
  // judged again on its built floor area, so a level the clean-up leaves whole can win (DECISIONS 60: a notched
  // plot gave 15 floors of 322 sq m, 4,830 sq m, where 14 floors of 449 sq m pass every rule). A level the search
  // found at the cap keeps the tallest-tower choice even when the clean-up leaves it a little short.
  const skip = new Set<number>();
  let why: string | null = null;
  for (let guard = 0; guard <= 2 * order.length; guard++) {
    const found = choose(skip);
    if (!found) break;
    const first = buildSlim(env, slices, cap, minPlate, found, found.t);
    if (typeof first === 'string') {
      why = why ?? first;
      skip.add(found.n);
      continue;
    }
    const key = `${found.n}:${found.podium}`;
    if (found.gfa < cap.disp && first.gfaDisp < found.gfa && !asBuilt.has(key)) {
      asBuilt.set(key, first.gfaDisp);
      continue;
    }
    return {
      build: (shift) => (shift === 0 ? first : buildSlim(env, slices, cap, minPlate, found, found.t - shift)),
      fallback: found.podium ? (shift) => buildSlim(env, slices, cap, minPlate, found, found.t - shift, true) : undefined,
      gfa: found.gfa,
      range: found.range,
      t: found.t,
    };
  }
  if (why) return why;
  // No level fits: name the rules that leave no plate at any level, each tested alone.
  const noPlate = (only: ReadonlySet<SearchRule>): boolean =>
    order.every(({ n }) => {
      const tower = slices[n - 1];
      const range = depthRange(env, tower);
      return [false, true].every((podium) => {
        if (podium && n === 1) return true;
        const evalAt = memoAt((t: number): Candidate => {
          const tp = clipBelow(env, tower, t);
          if (!tp) return fromPoly(null, []);
          const at = polyArea(tp);
          if (!podium) return fromPoly(tp, Array.from({ length: n }, () => at));
          const g = searchBase(env, slices[0], tp);
          return fromPoly(g, [g ? polyArea(g) : 0, ...Array.from({ length: n - 1 }, () => at)]);
        });
        return searchTrim(env, evalAt, range, cap, minPlate, isConvexPoly(tower) && groundConvex, { only }) === null;
      });
    });
  return noPlateReason(['openSpace', 'planted', 'facade'], noPlate, minPlate);
}

/** A band across the plot, u0 <= u <= u1 along the primary road, as a counter-clockwise ring. */
function bandRing(env: Env, u0: number, u1: number): Ring {
  const side = leftNormal(env.inward);
  const at = (u: number, d: number): Pt => add(env.origin, add(mul(side, u), mul(env.inward, d)));
  const r: Ring = [at(u0, -BIG), at(u1, -BIG), at(u1, BIG), at(u0, BIG)];
  return ringSignedArea(r) >= 0 ? r : r.reverse();
}

/** The block width the 1/8 rule asks for: the tower's perimeter plus the block's two sides, over 8, with half a metre in hand. */
function searchBaseWidth(env: Env, full: Poly, tower: Poly): number {
  const depth = (p: Pt): number => dot(sub(p, env.origin), env.inward);
  const reach = Math.max(0, Math.min(...tower[0].map(depth)) - Math.min(...full[0].map(depth)));
  return Math.max(2 * MODEL.openingRadius + BASE_WIDEN_MIN, (ringPerimeter(tower[0]) + 2 * reach) / RULES['B-FACADE'].params.perimeterDivisor + 2 * BASE_WIDEN_MIN);
}

/**
 * B's base as the search measures it (SPEC 16.3 as amended 9 Dec): the full base cut to a block centred on the
 * tower, as wide as the 1/8 rule asks (the tower's perimeter plus the block's two sides, over 8, with half a metre
 * in hand); the full base when that block does not pass the road-facing line rule. The base built for the design
 * (smallBase) is never wider than this when this passes, so the rules the search checks still hold on it.
 */
function searchBase(env: Env, ground: Poly, tower: Poly): Poly | null {
  const full = podiumOf(env, ground, tower);
  if (!full) return null;
  const side = leftNormal(env.inward);
  const us = tower[0].map((p) => dot(sub(p, env.origin), side));
  const uc = (Math.min(...us) + Math.max(...us)) / 2;
  const fu = full[0].map((p) => dot(sub(p, env.origin), side));
  const top = Math.min(Math.max(...us) - Math.min(...us), 2 * Math.max(uc - Math.min(...fu), Math.max(...fu) - uc));
  const w = searchBaseWidth(env, full, tower);
  if (w >= top) return full;
  const band = bandRing(env, uc - w / 2, uc + w / 2);
  const block = isConvexPoly(full) ? [clipConvex(full[0], band)] : largestPiece(intersect([full], [[band]]));
  if (!block || block[0].length < 3) return full;
  const joined = largestPiece(union([tower], [block]));
  return joined && facade(env, joined).pass ? joined.map((r) => dropCollinear(r, MODEL.snap)) : full;
}

/**
 * B's small base (SPEC 16.3 as amended 9 Dec): the tower plate joined to the front setback line by a block no
 * wider than the tower along the road, centred on it, and only as wide as the road-facing line rule needs (the
 * road-facing line must be longer than 1/8 of the base's perimeter). Null when no block narrower than the tower
 * passes, so the full-width base is used.
 */
function smallBase(env: Env, full: Poly, tower: Poly): { plate: Poly; width: number } | null {
  const side = leftNormal(env.inward);
  const us = tower[0].map((p) => dot(sub(p, env.origin), side));
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  const uc = (u0 + u1) / 2;
  const wt = u1 - u0;
  const fullArea = polyArea(full);
  const plateAt = (w: number): Poly | null => {
    const band = bandRing(env, uc - w / 2, uc + w / 2);
    const block = isConvexPoly(full) ? [clipConvex(full[0], band)] : largestPiece(intersect([full], [[band]]));
    if (!block || block[0].length < 3) return null;
    const joined = largestPiece(union([tower], [block]));
    return joined ? joined.map((r) => dropCollinear(r, MODEL.snap)) : null;
  };
  const ok = (p: Poly | null): boolean => p !== null && facade(env, p).pass;
  // The block never needs to be wider than the full base around the tower's centre, nor wider than the tower.
  const fu = full[0].map((p) => dot(sub(p, env.origin), side));
  const top = Math.min(wt, 2 * Math.max(uc - Math.min(...fu), Math.max(...fu) - uc));
  // The clean-up removes parts narrower than 8 m, so the block is at least that wide. The road-facing line can
  // fail at full width and pass on a narrower block (a front that turns away from the road), so the width the
  // search measured (searchBaseWidth) is tried first, then the full width.
  let lo = 2 * MODEL.openingRadius + 0.05;
  if (top - lo < 1) return null;
  const est = searchBaseWidth(env, full, tower);
  let hi = est < top && ok(plateAt(est)) ? est : top;
  if (hi === top && !ok(plateAt(top))) return null;
  if (ok(plateAt(lo))) hi = lo;
  else {
    for (let i = 0; i < BISECT / 2; i++) {
      const mid = (lo + hi) / 2;
      if (ok(plateAt(mid))) hi = mid;
      else lo = mid;
    }
  }
  // Confirm on the plate exactly as the design cleans it (opened, then opened again with the floors above), and
  // widen a little if the clean-up cost the rule. A block that saves no ground is no small base.
  for (let w = hi; w <= top; w = w >= top ? Infinity : Math.min(top, w * BASE_WIDEN + BASE_WIDEN_MIN)) {
    const p = plateAt(w);
    const opened = p ? largestPiece(openPlate([p])) : null;
    const cleaned = opened ? largestPiece(openPlate([opened])) : null;
    if (!opened || !cleaned || polyArea(cleaned) >= fullArea - 1) return null;
    if (ok(cleaned) && pointInPoly(interiorPoint(tower), cleaned)) return { plate: opened, width: w };
  }
  return null;
}

function buildSlim(env: Env, slices: Poly[], cap: Cap, minPlate: number, best: { n: number; podium: boolean; cause: TrimCause | null; range: [number, number] }, t: number, fullBase = false): Draft | string {
  const tower = clipBelow(env, slices[best.n - 1], t);
  if (!tower) return 'No floor plate of the minimum size fits.';
  const notes: string[] = [];
  let full: Poly | null = null;
  let small: { plate: Poly; width: number } | null = null;
  if (best.podium) {
    full = podiumOf(env, slices[0], tower);
    small = full && !fullBase ? smallBase(env, full, tower) : null;
  }
  const plates: (Poly | null)[] = Array.from({ length: best.n }, () => tower);
  if (best.podium) {
    const within = RULES['B-FACADE'].params.maxDistance;
    if (small) {
      plates[0] = small.plate;
      notes.push(`A tower on a small base: a one-storey block ${fmtM1(small.width)} wide joins the tower to the front setback line, so the road-facing line is within ${within} m of the road.`);
    } else {
      plates[0] = full;
      notes.push(
        fullBase
          ? `A tower on a one-storey base as wide as the tower, reaching forward to the setback line: a narrower base did not pass every rule here.`
          : `A tower on a one-storey base as wide as the tower, reaching forward to the setback line, so the road-facing line is within ${within} m of the road.`,
      );
    }
  }
  const clean = cleanStack(plates, minPlate);
  if (!clean.length) {
    const first = plates[0] ? largestPiece(openPlate([plates[0]])) : null;
    const left = first ? areaR(polyArea(first)) : 0;
    return `Trimmed to meet the rules, the straight tower plate keeps only ${fmtInt(left)} sq m in parts at least ${2 * MODEL.openingRadius} m wide, under the ${minPlate} sq m minimum.`;
  }
  const trim = t < best.range[1] - MODEL.checkTolerance ? (best.cause ?? 'facade') : null;
  const draft = finishFill(env, clean, cap, minPlate, notes, trim, { end: 'slope', rule: 'B-HEIGHT', constantPlate: true });
  // What the small base gives up: the floor area the full-width base would reach, when that reaches the cap.
  if (full && plates[0] !== full && draft.stop && !draft.stop.capped) {
    const fullRows = fillRows([polyArea(full), ...clean.slice(1).map(polyArea)], cap, minPlate);
    const given = fullRows.disp - draft.gfaDisp;
    if (fullRows.capped && given > 0) draft.stop = { ...draft.stop, smallBase: given };
  }
  return { ...draft, podiumFloors: best.podium ? 1 : 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// Under "Most sellable area" (SPEC 15.G as amended): the same free choices, scored by the sellable figure. The
// scores here are estimates on areas (each distinct slice shrunk once, every cut measured by half-plane areas);
// tracks.ts builds the best few exactly, checks them like any design and keeps the one that truly sells most.

/** Grid points across the cut range, and refinements around the best. */
const AIM_GRID = 24;
const AIM_REFINE = 8;
const AIM_ROUNDS = 2;
/** Bisection steps of the rule search for a straight tower level not already searched. */
const AIM_TRIM_STEPS = 14;

/** A cut chosen for sellable area: estimated sellable figure and floors. */
export interface AimCut {
  t: number;
  sellable: number;
  floors: number;
}

/** Estimated sellable figure of floors with these exact areas and lit shares. */
function sellableEstimate(env: Env, areas: number[], lit: (k: number) => number): number {
  const shown = areas.map(areaR);
  const gfa = shown.reduce((x, y) => x + y, 0);
  return usableOf(env, gfa, shown.map((a, k) => ({ area: a, lit: lit(k) }))).usable.sellable;
}

/**
 * Whether an estimate may beat a built design: estimates round each floor before the clean-up and the last floor's
 * trim, so they can be a few sq m off the built figure. A fifth of a percent plus a few sq m is kept in hand.
 */
export function mayBeat(est: { sellable: number; floors: number }, built: { sellable: number; floors: number }): boolean {
  const slack = 2 + Math.ceil(0.002 * built.sellable) + est.floors;
  return est.sellable + slack > built.sellable;
}

/** More sellable wins; then fewer floors; then the deeper cut (closer to the design with the most floor area). */
const aimBetter = (a: AimCut, b: AimCut | null): boolean => !b || a.sellable > b.sellable || (a.sellable === b.sellable && (a.floors < b.floors || (a.floors === b.floors && a.t > b.t)));

/** Lit share of a slice cut at t, from the slice shrunk once. */
function litAt(env: Env, slice: Poly, t: number): number {
  const h = below(env, t);
  const a = areaHalfPlane(slice, h.n, h.c);
  return a > 0 ? Math.min(1, Math.max(0, (a - shrunkBelow(slice, env.usefulDepth, h.n, h.c - env.usefulDepth)) / a)) : 1;
}

/** A and C (and D): the cut in [lo, hi] whose fill to the cap sells the most, as estimated. */
export function aimCut(env: Env, slices: Poly[], cap: Cap, minPlate: number, lo: number, hi: number): AimCut | null {
  if (!slices.length || !(hi > lo)) return null;
  const at = (t: number): AimCut => {
    const h = below(env, t);
    const rows = fillRows(slices.map((p) => areaHalfPlane(p, h.n, h.c)), cap, minPlate);
    return { t, sellable: rows.areas.length ? sellableEstimate(env, rows.areas, (k) => litAt(env, slices[k], t)) : 0, floors: rows.areas.length };
  };
  let best: AimCut | null = null;
  let step = (hi - lo) / AIM_GRID;
  for (let i = 1; i <= AIM_GRID; i++) {
    const c = at(i === AIM_GRID ? hi : lo + i * step);
    if (aimBetter(c, best)) best = c;
  }
  for (let round = 0; round < AIM_ROUNDS && best; round++) {
    const a = Math.max(lo, best.t - step);
    const b = Math.min(hi, best.t + step);
    step = (b - a) / AIM_REFINE;
    for (let i = 0; i <= AIM_REFINE; i++) {
      const c = at(a + i * step);
      if (c.t > lo && aimBetter(c, best)) best = c;
    }
  }
  return best && best.floors > 0 ? best : null;
}

/** A and C (and D) built at a cut chosen for sellable area; the rear cut is then the choice, not a rule. */
export function aimFill(env: Env, slices: Poly[], cap: Cap, minPlate: number, end: StackEnd, t: number, keep?: FillOpts['keep']): Prepared {
  const range = depthRange(env, slices[0]);
  const h = below(env, t);
  const reached = fillRows(slices.map((p) => areaHalfPlane(p, h.n, h.c)), cap, minPlate);
  return {
    build: (shift) => buildFill(env, slices, cap, minPlate, range, t - shift, null, end, { choice: keep !== undefined, keep, spread: false, aim: true }),
    gfa: reached.disp,
    capped: reached.capped,
    range: [range[0], t],
    t,
  };
}

/** A straight tower candidate under "Most sellable area". */
export interface SlimAim extends AimCut {
  n: number;
  prepared: Prepared;
}

/**
 * B under "Most sellable area": every level (plate and floors), each with its cut as today (the deepest that passes)
 * and the shallowest cut whose floors still reach the cap. On a fixed number of floors a deeper cut never sells
 * less until the cap is reached, so these two are the cuts worth scoring. Levels that cannot beat the best so far
 * (an upper bound from the cap, the plate and its lit area) are skipped, starting from the design with the most
 * floor area (`beat`); only candidates estimated to beat it are returned, best first.
 */
export function slimAim(env: Env, slices: Poly[], cap: Cap, minPlate: number, keepBest: number, beat: { sellable: number; floors: number }, trims: LevelTrims = new Map()): SlimAim[] {
  if (!slices.length) return [];
  const share = env.input.sellableShare;
  const groundConvex = isConvexPoly(slices[0]);
  const a0 = polyArea(slices[0]);
  const capPlain = usableOf(env, cap.disp, [{ area: cap.disp, lit: 1 }]).usable.sellable;
  // A bound for each level from areas alone (no rule is applied, so no cut that passes can do better): the tower
  // floors scored at the full plate and at the shallowest cut that reaches the cap (on a fixed number of floors the
  // score rises with the cut until the cap is reached, then the plates only get deeper), plus what a base as large
  // as the ground slice could add on its one floor.
  const levels = slices.map((tower, k) => {
    const n = k + 1;
    const range = depthRange(env, tower);
    const areaAt = (t: number): number => {
      const h = below(env, t);
      return areaHalfPlane(tower, h.n, h.c);
    };
    const scoreAt = (t: number): number => {
      const at = areaAt(t);
      const rows = fillRows(Array.from({ length: n }, () => at), cap, minPlate);
      const lit = litAt(env, tower, t);
      return (rows.areas.length ? sellableEstimate(env, rows.areas, () => lit) : 0) + Math.floor(share * Math.max(0, a0 - at) + 1e-9);
    };
    let ub = scoreAt(range[1]);
    if (n * areaAt(range[1]) >= cap.disp) {
      let lo = range[0];
      let hi = range[1];
      for (let i = 0; i < BISECT / 2; i++) {
        const mid = (lo + hi) / 2;
        if (n * areaAt(mid) >= cap.disp) hi = mid;
        else lo = mid;
      }
      ub = Math.max(ub, scoreAt(hi));
    }
    // Never more than the plain figure at the cap; one parking space in hand, since fewer units can free a space.
    ub = Math.min(ub, capPlain) + MODEL.parkingAreaPerSpace;
    // The fewest floors the level can stand on: its largest plates (a cut only adds floors).
    const fewest = fillRows([Math.max(a0, areaAt(range[1])), ...Array.from({ length: n - 1 }, () => areaAt(range[1]))], cap, minPlate).areas.length;
    return { n, ub, fewest };
  });
  levels.sort((x, y) => y.ub - x.ub || x.fewest - y.fewest || x.n - y.n);
  const found: SlimAim[] = [];
  let best: AimCut = { t: Infinity, ...beat };
  for (const { n, ub, fewest } of levels) {
    // Skip a level that cannot sell more, nor as much on fewer floors.
    if (ub < best.sellable || (ub <= best.sellable + MODEL.parkingAreaPerSpace && fewest >= best.floors)) continue;
    const tower = slices[n - 1];
    const range = depthRange(env, tower);
    for (const podium of [false, true]) {
      if (podium && n === 1) continue;
      const evalAt = memoAt((t: number): Candidate => {
        const tp = clipBelow(env, tower, t);
        if (!tp) return fromPoly(null, []);
        const at = polyArea(tp);
        if (!podium) return fromPoly(tp, Array.from({ length: n }, () => at));
        const g = searchBase(env, slices[0], tp);
        return fromPoly(g, [g ? polyArea(g) : 0, ...Array.from({ length: n - 1 }, () => at)]);
      });
      const key = `${n}:${podium}`;
      let trim = trims.get(key);
      if (trim === undefined) {
        // A coarser cut than B's own search (a 4,096th of the plate's depth): the design is built and checked exactly.
        const f = searchTrim(env, evalAt, range, cap, minPlate, isConvexPoly(tower) && groundConvex, {}, AIM_TRIM_STEPS);
        trim = f ? { t: f.t, cause: f.cause, base: evalAt(f.t).potential[0] ?? 0 } : null;
        trims.set(key, trim);
      }
      if (trim === null) continue;
      const tt = trim.t;
      // Scored on areas: the tower plate cut at t, and the base as found at the cut that passes, less what the
      // tower gives up (the block to the road stays). No clipping per score.
      const towerAt = (t: number): number => {
        const h = below(env, t);
        return areaHalfPlane(tower, h.n, h.c);
      };
      const base = trim.base;
      const potentialAt = (t: number): number[] => {
        const at = towerAt(t);
        return podium ? [Math.max(at, base - (towerAt(tt) - at)), ...Array.from({ length: n - 1 }, () => at)] : Array.from({ length: n }, () => at);
      };
      // The base's lit share, measured once on the base found at the cut that passes.
      let baseLit = 1;
      if (podium) {
        const g = evalAt(tt).ground();
        if (g) baseLit = Math.min(1, litArea(g, env.usefulDepth) / Math.max(1e-9, polyArea(g)));
      }
      const score = (t: number): AimCut => {
        const rows = fillRows(potentialAt(t), cap, minPlate);
        const lit = litAt(env, tower, t);
        return { t, sellable: rows.areas.length ? sellableEstimate(env, rows.areas, (k) => (podium && k === 0 ? baseLit : lit)) : 0, floors: rows.areas.length };
      };
      let top = score(tt);
      if (fillRows(potentialAt(tt), cap, minPlate).capped) {
        // The shallowest cut whose floors still reach the cap.
        let lo = range[0];
        let hi = tt;
        for (let i = 0; i < BISECT / 2; i++) {
          const mid = (lo + hi) / 2;
          if (fillRows(potentialAt(mid), cap, minPlate).disp >= cap.disp) hi = mid;
          else lo = mid;
        }
        const shallow = score(hi);
        if (hi < tt && aimBetter(shallow, top)) top = shallow;
      }
      const pick = { n, podium, cause: trim.cause, range };
      const t = top.t;
      const cand: SlimAim = {
        ...top,
        n,
        prepared: {
          build: (shift) => buildSlim(env, slices, cap, minPlate, pick, t - shift),
          fallback: podium ? (shift) => buildSlim(env, slices, cap, minPlate, pick, t - shift, true) : undefined,
          gfa: fillRows(potentialAt(t), cap, minPlate).disp,
          range: [range[0], t],
          t,
        },
      };
      if (mayBeat(cand, beat)) found.push(cand);
      if (aimBetter(cand, best)) best = cand;
      break;
    }
  }
  return found.sort((x, y) => (aimBetter(x, y) ? -1 : aimBetter(y, x) ? 1 : 0)).slice(0, keepBest);
}

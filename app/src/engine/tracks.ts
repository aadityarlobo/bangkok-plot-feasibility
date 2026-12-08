// The two tracks (SPEC 4, 15.C, 15.E) and their designs.

import { MODEL, RULES } from '../rules';
import { aimLimit, finishDesign, unavailable } from './checks';
import type { Cap, Env } from './env';
import { aimCut, aimFill, fillDraft, mayBeat, slimAim, slimDraft } from './design';
import type { AimCut, FillOpts, LevelTrims, Prepared, StackEnd, Stop } from './design';
import { mpolyArea, mpolyPoints } from './geom';
import type { MPoly, Poly } from './geom';
import { heightModel } from './height';
import type { HeightModel } from './height';
import { facade, requiredOpen } from './measure';
import { openPlate } from './morph';
import { cornerSplays, footprintOf, lowriseSetbacks, towerSetbacks } from './setbacks';
import type { EdgeRule } from './setbacks';
import { buildStack } from './stack';
import type { Stack } from './stack';
import { areaR, areaUp, fmtArea, fmtM2, h1 } from './round';
import type { Design, DesignId, TrackId } from './types';

const FRONT = RULES['B-FRONT'].params;
const HR = RULES['B-HR'].params;
/** Rear-cut nudges tried when the finished design misses a row by rounding or clean-up, m. */
const RETRY_SHIFTS = [0, 0.05, 0.25, 1, 2, 4];

export interface TrackBuild {
  id: TrackId;
  allowed: boolean;
  reasons: string[];
  setbacks: EdgeRule[];
  /** Low-rise only: storeys and height the setbacks were solved for. */
  solvedFor: { floors: number; height: number } | null;
  footprint: MPoly;
  pieces: MPoly;
  hm: HeightModel | null;
  stack: Stack | null;
  /** Local floors of the fill design (A or C) and of the other design, for attribution and D. */
  fill: Poly[];
  designs: Design[];
  /** What stopped each design, parallel to designs (null when not available). */
  stops: (Stop | null)[];
  /** Low-rise only: builds "Low and wide" for the second slot when fewer than two designs are offered (DECISIONS 61). */
  wide?: () => Built | string;
}

interface Built {
  design: Design;
  floors: Poly[];
  stop: Stop | null;
}

/** Under "Most sellable area", at most this many of the best estimated alternatives are built exactly and checked. */
const AIM_BUILDS = 2;
/** The cut search's grid (design.ts AIM_GRID), for the nudge size. */
const AIM_GRID_STEPS = 24;

/** An estimate worth building against a built design (see design.ts mayBeat). */
const worth = (c: AimCut, d: Design): boolean => mayBeat(c, { sellable: d.saleableArea, floors: d.floorsCount });

/** Under "Most sellable area": x sells more than y, or as much on fewer floors. */
function sellsMore(x: Design, y: Design): boolean {
  return x.saleableArea > y.saleableArea || (x.saleableArea === y.saleableArea && x.floorsCount < y.floorsCount);
}

/**
 * Under "Most sellable area": the offered design that sells most (equal: fewer floors), among the design with the
 * most floor area (index 0) and the alternatives. The design with the most floor area stays, unchanged, unless one
 * strictly beats it; a winner says in its limit what it was chosen over. Returns the index chosen.
 */
function chooseAim(env: Env, cap: Cap, built: Built[]): number {
  let k = 0;
  built.forEach((b, i) => {
    if (i > 0 && b.design.valid && (!built[k].design.valid || sellsMore(b.design, built[k].design))) k = i;
  });
  if (k === 0 || !built[0].design.valid) return k;
  const win = built[k];
  win.design.limit = aimLimit(env, win.design, built[0].design, cap);
  if (win.stop) win.stop = { ...win.stop, aim: true };
  return k;
}

/** Nudges tried, each a quarter of a search grid step deeper, when a built fill sells less than its estimate. */
const AIM_NUDGES = 3;

/**
 * A fill built at a cut chosen for sellable area can land a sq m or two short of its estimate (each floor is
 * rounded, and the clean-up trims the plate): the cut is then moved a little deeper, never past the cut that passes.
 */
function nudged<T extends { built: Built }>(est: AimCut, lo: number, hi: number, make: (t: number) => T): T {
  const step = (hi - lo) / (AIM_GRID_STEPS * 4);
  let best: T | null = null;
  for (let k = 0; k <= AIM_NUDGES; k++) {
    const t = Math.min(hi, est.t + k * step);
    const got = make(t);
    if (!best || (got.built.design.valid && (!best.built.design.valid || sellsMore(got.built.design, best.built.design)))) best = got;
    // Only a shortfall the size of the rounding is worth a deeper cut; a larger one is the estimate's own error.
    const short = est.sellable - best.built.design.saleableArea;
    if (!best.built.design.valid || short <= 0 || short > 2 * est.floors || t >= hi) break;
  }
  return best!;
}

/**
 * Build alternatives in order of their estimate (best first) until none left could beat the best built so far,
 * then choose. Index 0 is the design with the most floor area, already built.
 */
function buildAim<T extends { built: Built }>(env: Env, cap: Cap, today: T, cands: { est: AimCut; make: () => T }[]): T {
  const all: T[] = [today];
  let best = today.built.design;
  for (const c of cands.slice(0, AIM_BUILDS)) {
    if (best.valid && !worth(c.est, best)) break;
    const t = c.make();
    all.push(t);
    if (t.built.design.valid && (!best.valid || sellsMore(t.built.design, best))) best = t.built.design;
  }
  return all[chooseAim(env, cap, all.map((x) => x.built))];
}

/** Further cuts tried, as shares of the remaining plate depth, when the small nudges do not pass. */
const SCAN_STEPS = 16;

/**
 * Build a design, nudging the rear trim further if the final check finds a case the search could not see
 * (the clean-up of the plate changes its outline, and with it the road-facing line). A design is offered only
 * when every pass/fail row of its own checklist passes; otherwise it is not available and says why.
 */
function buildDesign(env: Env, id: DesignId, name: string, track: TrackId, hm: HeightModel, prepared: Prepared | string): Built {
  if (typeof prepared === 'string') return { design: unavailable(env, id, name, track, [prepared], hm), floors: [], stop: null };
  const make = prepared.build;
  const shifts: number[] = prepared.range ? [...RETRY_SHIFTS] : [0];
  if (prepared.range) {
    const room = prepared.t - prepared.range[0];
    for (let k = 1; k < SCAN_STEPS; k++) {
      const s = (room * k) / SCAN_STEPS;
      if (s > RETRY_SHIFTS[RETRY_SHIFTS.length - 1]) shifts.push(s);
    }
  }
  let failed: Design | null = null;
  let firstWhy: string | null = null;
  // B: when its small base fails a row, the same tower on today's full-width base is tried before any other change.
  const makers = prepared.fallback ? [make, prepared.fallback] : [make];
  scan: for (const shift of shifts) {
    for (const m of makers) {
      const d = m(shift);
      if (typeof d === 'string') {
        firstWhy = firstWhy ?? d;
        break scan;
      }
      // After the first failure, a plate whose road-facing line fails is skipped without the full checklist
      // (that row would fail it): the scan only needs the first full failure, for the reason.
      if (failed && d.floors.length && !facade(env, d.floors[0]).pass) continue;
      const design = finishDesign(env, { id, name, track, floors: d.floors, podiumFloors: d.podiumFloors, stop: d.stop, hm, reasons: [], notes: d.notes, pushed: null });
      if (design.valid) return { design, floors: d.floors, stop: d.stop };
      failed = failed ?? design;
    }
  }
  if (!failed) return { design: unavailable(env, id, name, track, [firstWhy ?? 'No floor plate of the minimum size fits.'], hm), floors: [], stop: null };
  const rows = failed.checklist.filter((c) => c.pass === false).map((c) => `${c.label.toLowerCase()} (${c.note || `${c.provided}, needs ${c.required}`})`);
  return { design: unavailable(env, id, name, track, [`No version of this design passes every rule here: it fails the ${rows.join('; the ')}.`], hm), floors: [], stop: null };
}

function unavailableBoth(env: Env, track: TrackId, reasons: string[], hm: HeightModel): Design[] {
  return track === 'tower'
    ? [unavailable(env, 'A', 'Full block', 'tower', reasons, hm), unavailable(env, 'B', 'Straight tower', 'tower', reasons, hm)]
    : [unavailable(env, 'C', 'Low-rise', 'lowrise', reasons, hm), unavailable(env, 'D', 'Open low-rise', 'lowrise', reasons, hm)];
}

export function towerTrack(env: Env): TrackBuild {
  const ctx = env.ctx;
  const setbacks = towerSetbacks(ctx, env.input.fireLanePlanted);
  const base: TrackBuild = { id: 'tower', allowed: false, reasons: [], setbacks, solvedFor: null, footprint: [], pieces: [], hm: null, stack: null, fill: [], designs: [], stops: [null, null] };
  const fallbackHm = heightModel(ctx, ctx.ring);
  if (!env.frontage10) {
    const longest = ctx.chains.reduce<{ len: number; w: number } | null>((b, c) => {
      const w = ctx.roads.find((r) => r.key === c.roadKey)?.width ?? 0;
      return !b || c.length > b.len ? { len: c.length, w } : b;
    }, null);
    const why = `Not allowed: a high-rise or extra-large building needs ${fmtM2(FRONT.minFrontage)} of frontage on a road at least ${fmtM2(FRONT.minRoadWidth)} wide` + (longest ? ` (longest frontage ${fmtM2(longest.len)} on a ${longest.w} m road).` : '.');
    return { ...base, reasons: [why], hm: fallbackHm, designs: unavailableBoth(env, 'tower', [why], fallbackHm) };
  }
  const footprint = footprintOf(ctx, setbacks, []);
  const pieces = openPlate(footprint);
  const hm = heightModel(ctx, mpolyPoints(footprint).length ? mpolyPoints(footprint) : ctx.ring);
  const stack = buildStack(pieces, hm, env.input.floorHeight, env.input.roofAllowance, MODEL.minPlateTower, MODEL.maxLevels);
  if (!stack.levels.length) {
    const why = `Not allowed: the ${fmtM2(RULES['B-HR-SB'].params.distance)} setbacks leave no room for a ${MODEL.minPlateTower} sq m plate.`;
    return { ...base, footprint, pieces, hm, stack, reasons: [why], designs: unavailableBoth(env, 'tower', [why], hm) };
  }
  const slices = stack.levels.map((l) => l.chosen);
  const cap = env.towerCap;
  const prepA = fillDraft(env, slices, cap, MODEL.minPlateTower, { end: 'slope', rule: 'B-HEIGHT' });
  let a = buildDesign(env, 'A', 'Full block', 'tower', hm, prepA);
  const trims: LevelTrims = new Map();
  let b = buildDesign(env, 'B', 'Straight tower', 'tower', hm, slimDraft(env, slices, cap, MODEL.minPlateTower, trims));
  if (env.aim === 'sellable') {
    // A has the largest plates on the fewest floors, so with nothing over the lit cap nothing can sell more.
    if (typeof prepA !== 'string' && prepA.range && a.design.valid && a.design.usable.capCut > 0) {
      const cut = aimCut(env, slices, cap, MODEL.minPlateTower, prepA.range[0], prepA.t);
      if (cut && cut.t < prepA.t - MODEL.checkTolerance && worth(cut, a.design)) {
        const lo = prepA.range[0];
        a = buildAim(env, cap, { built: a }, [{ est: cut, make: () => nudged(cut, lo, prepA.t, (t) => ({ built: buildDesign(env, 'A', 'Full block', 'tower', hm, aimFill(env, slices, cap, MODEL.minPlateTower, { end: 'slope', rule: 'B-HEIGHT' }, t)) })) }]).built;
      }
    }
    if (b.design.valid) {
      const cands = slimAim(env, slices, cap, MODEL.minPlateTower, AIM_BUILDS, { sellable: b.design.saleableArea, floors: b.design.floorsCount }, trims);
      b = buildAim(env, cap, { built: b }, cands.map((c) => ({ est: c, make: () => ({ built: buildDesign(env, 'B', 'Straight tower', 'tower', hm, c.prepared) }) }))).built;
    }
  }
  if (b.design.available && a.design.available && sameFloors(a.floors, b.floors)) b.design.notes.push('Same as A on this plot: the height slope never narrows the plate before the cap.');
  return { ...base, allowed: true, footprint, pieces, hm, stack, fill: a.floors, designs: [a.design, b.design], stops: [a.stop, b.stop] };
}

/** An upper bound on fillRows(...).disp over any rear trim of the first n slices. */
function upperGfa(stack: Stack, n: number, capDisp: number): number {
  let s = 0;
  // A millimetre square in hand covers rounding in the clipped areas the search measures.
  for (let k = 0; k < n; k++) s += areaR(stack.levels[k].chosenArea + 1e-3);
  return Math.min(capDisp, s);
}

function sameFloors(p: Poly[], q: Poly[]): boolean {
  return p.length === q.length && p.every((x, i) => Math.abs(mpolyArea([x]) - mpolyArea([q[i]])) < MODEL.checkTolerance);
}

interface LowEntry {
  setbacks: EdgeRule[];
  key: string;
  footprint: MPoly;
  pieces: MPoly;
  hm: HeightModel;
  stack: Stack;
}

interface LowPick {
  n: number;
  gfa: number;
  prep: Prepared;
  end: StackEnd;
  entry: LowEntry;
  /** The plate is the smallest that still reaches the limit on these floors. */
  spread: boolean;
}

interface LowSearch {
  /** Candidates, most preferred first (see lowSearch); produced as they are asked for. */
  ranked: Iterable<LowPick>;
  /** The fill found for each floor count, for D's search to start from. */
  preps: Map<number, Prepared>;
  /** Why no candidate was found, when none was. */
  why: () => string | null;
  /** The usual fill for n floors (the deepest cut that passes), or why there is none; null when n is not searched. */
  prepOf: (n: number) => { prep: Prepared | string; entry: LowEntry } | null;
}

/**
 * The low-rise search shared by C and D (SPEC 15.G). For every floor count under 23 m: the stack with that
 * count's setbacks, filled to the cap (D: keeping its extra open ground). The most floor area wins. When the
 * floor area limit is reached, several floor counts reach it: the most floors that reach it are preferred, each
 * on the smallest plate that still reaches it, so the same building stands on less ground. The usual fill (the
 * fewest floors, full plates) comes last.
 */
function lowSearch(env: Env, nMax: number, entryOf: (n: number) => LowEntry, optsOf: (n: number) => FillOpts, upper: (n: number, e: LowEntry) => number, allow: (n: number) => boolean = () => true): LowSearch {
  const cap = env.lowCap;
  const min = MODEL.minPlateLowrise;
  const preps = new Map<number, Prepared>();
  let best: LowPick | null = null;
  let firstFail: number | null = null;
  const slicesOf = (n: number, e: LowEntry): Poly[] => e.stack.levels.slice(0, n).map((l) => l.chosen);
  const prepFor = (n: number, e: LowEntry, end: StackEnd): Prepared | string => {
    const have = preps.get(n);
    if (have) return have;
    const p = fillDraft(env, slicesOf(n, e), cap, min, end, { ...optsOf(n), explain: false });
    if (typeof p !== 'string') preps.set(n, p);
    return p;
  };
  for (let n = 1; n <= nMax; n++) {
    if (!allow(n)) continue;
    const entry = entryOf(n);
    if (entry.stack.levels.length < n) continue;
    // Skip n when it cannot beat the best so far: the trimmed stack's shown total is at most the cap and at
    // most the sum of the untrimmed slices' shown areas (trimming only shrinks a slice).
    if (best && upper(n, entry) <= best.gfa) continue;
    // Why the stack ends at n floors is settled once the best n is known (the object is read when the design is built).
    const end: StackEnd = { end: 'slope', rule: 'B-HEIGHT' };
    const prep = prepFor(n, entry, end);
    if (typeof prep === 'string') {
      firstFail = firstFail ?? n;
      continue;
    }
    if (!best || prep.gfa > best.gfa) best = { n, gfa: prep.gfa, prep, end, entry, spread: false };
  }
  const why = (): string | null => {
    if (best || firstFail === null) return null;
    const r = fillDraft(env, slicesOf(firstFail, entryOf(firstFail)), cap, min, { end: 'slope', rule: 'B-HEIGHT' }, { ...optsOf(firstFail), explain: true });
    return typeof r === 'string' ? r : null;
  };
  const top = best;
  function* ranked(): Generator<LowPick> {
    if (!top) return;
    // The limit is reached by some floor count: on full plates the remainder under the cap can be too small for
    // another floor, so a count with smaller plates may reach the limit where the best fill stops short of it.
    if (top.prep.capped || [...preps.values()].some((p) => p.capped)) {
      // The limit is reached: from the most floors down, each count whose fill reaches it, on its smallest plate.
      for (let n = nMax; n >= 1; n--) {
        if (!allow(n)) continue;
        const entry = entryOf(n);
        if (entry.stack.levels.length < n || upper(n, entry) < cap.disp - n) continue;
        const end: StackEnd = { end: 'slope', rule: 'B-HEIGHT' };
        const prep = prepFor(n, entry, end);
        if (typeof prep === 'string' || !prep.capped) continue;
        const spread = fillDraft(env, slicesOf(n, entry), cap, min, end, { ...optsOf(n), hi: prep.t, spreadTo: cap.disp, explain: false });
        if (typeof spread !== 'string') yield { n, gfa: cap.disp, prep: spread, end, entry, spread: true };
      }
    } else {
      // An uncapped tie (rare): the most floors with the same shown total, on the usual fill.
      for (let n = nMax; n > top.n; n--) {
        const prep = preps.get(n);
        if (prep && !prep.capped && prep.gfa === top.gfa) yield { n, gfa: prep.gfa, prep, end: { end: 'slope', rule: 'B-HEIGHT' }, entry: entryOf(n), spread: false };
      }
    }
    yield top;
  }
  const prepOf = (n: number): { prep: Prepared | string; entry: LowEntry } | null => {
    if (!allow(n)) return null;
    const entry = entryOf(n);
    if (entry.stack.levels.length < n) return null;
    return { prep: prepFor(n, entry, { end: 'slope', rule: 'B-HEIGHT' }), entry };
  };
  return { ranked: { [Symbol.iterator]: ranked }, preps, why, prepOf };
}

/** Name what ends a stack of n floors, once n is chosen (read when the design's limit is written). */
function settleEnd(env: Env, pick: LowPick, nMax: number, keyOf: (n: number) => string): void {
  const fh = env.input.floorHeight;
  if (pick.n === nMax) {
    pick.end.end = 'lowriseCeiling';
    pick.end.rule = 'B-HR';
  } else if (keyOf(pick.n + 1) !== pick.entry.key) {
    // One more storey changes the setbacks: name the rule of the first edge whose setback grows.
    const next = lowriseSetbacks(env.ctx, pick.n + 1, (pick.n + 1) * fh);
    const grown = next.findIndex((s, i) => s.distance > pick.entry.setbacks[i].distance + 1e-9);
    pick.end.end = 'setbacks';
    pick.end.rule = grown >= 0 ? next[grown].ruleIds[0] : 'B-SIDE-BKK';
  }
}

/**
 * Build the candidates in order; the first that passes every row wins. A smaller plate must still reach the
 * limit when built, and must not hold less than the usual fill's shown total.
 */
function buildFirst(env: Env, id: DesignId, name: string, search: LowSearch, nMax: number, keyOf: (n: number) => string): { built: Built; pick: LowPick } | null {
  let first: { built: Built; pick: LowPick } | null = null;
  for (const pick of search.ranked) {
    settleEnd(env, pick, nMax, keyOf);
    const built = buildDesign(env, id, name, 'lowrise', pick.entry.hm, pick.prep);
    if (built.design.valid && (!pick.spread || built.design.floorArea >= pick.gfa)) return { built, pick };
    if (!pick.spread) first = first ?? { built, pick };
  }
  return first;
}

/**
 * C and D under "Most sellable area": for every floor count, the cut whose fill sells the most (estimated), the
 * best few built exactly, and the winner against the design with the most floor area (equal: fewer floors).
 */
function aimLow(env: Env, id: DesignId, name: string, search: LowSearch, nMax: number, keyOf: (n: number) => string, today: { built: Built; pick: LowPick }, keep?: FillOpts['keep']): { built: Built; pick: LowPick } {
  const min = MODEL.minPlateLowrise;
  const cands: { cut: AimCut; n: number; entry: LowEntry; lo: number; hi: number }[] = [];
  for (let n = 1; n <= nMax; n++) {
    const got = search.prepOf(n);
    if (!got || typeof got.prep === 'string' || !got.prep.range) continue;
    const slices = got.entry.stack.levels.slice(0, n).map((l) => l.chosen);
    const cut = aimCut(env, slices, env.lowCap, min, got.prep.range[0], got.prep.t);
    if (cut && worth(cut, today.built.design)) cands.push({ cut, n, entry: got.entry, lo: got.prep.range[0], hi: got.prep.t });
  }
  cands.sort((x, y) => y.cut.sellable - x.cut.sellable || x.cut.floors - y.cut.floors || y.cut.t - x.cut.t);
  return buildAim(
    env,
    env.lowCap,
    today,
    cands.map((c) => ({
      est: c.cut,
      make: () => {
        const slices = c.entry.stack.levels.slice(0, c.n).map((l) => l.chosen);
        return nudged(c.cut, c.lo, c.hi, (t) => {
          const end: StackEnd = { end: 'slope', rule: 'B-HEIGHT' };
          const prep = aimFill(env, slices, env.lowCap, min, end, t, keep);
          const pick: LowPick = { n: c.n, gfa: prep.gfa, prep, end, entry: c.entry, spread: false };
          settleEnd(env, pick, nMax, keyOf);
          return { built: buildDesign(env, id, name, 'lowrise', c.entry.hm, prep), pick };
        });
      },
    })),
  );
}

/** D keeps this much open ground: 10% of the plot more than the rules ask, and never less than 40% of the plot. */
export function openKeep(env: Env): (gfa: number, fmax: number) => number {
  return (gfa, fmax) => Math.max(MODEL.openDesignPlotShare * env.plotArea, requiredOpen(env, gfa, fmax, false).value + MODEL.openDesignExtraShare * env.plotArea);
}

export function lowriseTrack(env: Env): TrackBuild {
  const ctx = env.ctx;
  const fh = env.input.floorHeight;
  let nMax = 0;
  while (h1((nMax + 1) * fh) < HR.heightThreshold) nMax++;
  const splays = cornerSplays(ctx);
  const cache = new Map<string, LowEntry>();
  const keys: string[] = [];
  const keyOf = (n: number): string => {
    if (!keys[n]) keys[n] = lowriseSetbacks(ctx, n, n * fh).map((s) => s.distance.toFixed(4)).join('|');
    return keys[n];
  };
  const entryOf = (n: number): LowEntry => {
    const key = keyOf(n);
    let entry = cache.get(key);
    if (!entry) {
      const setbacks = lowriseSetbacks(ctx, n, n * fh);
      const footprint = footprintOf(ctx, setbacks, splays);
      const hm = heightModel(ctx, mpolyPoints(footprint).length ? mpolyPoints(footprint) : ctx.ring);
      const pieces = openPlate(footprint, MODEL.openingRadiusLowrise);
      entry = { setbacks, key, footprint, pieces, hm, stack: buildStack(pieces, hm, fh, env.input.roofAllowance, MODEL.minPlateLowrise, nMax) };
      cache.set(key, entry);
    }
    return entry;
  };
  const cSearch = lowSearch(env, nMax, entryOf, () => ({}), (n, e) => upperGfa(e.stack, n, env.lowCap.disp));
  const cFirst = buildFirst(env, 'C', 'Low-rise', cSearch, nMax, keyOf);
  const cPick = cFirst && env.aim === 'sellable' && cFirst.built.design.valid ? aimLow(env, 'C', 'Low-rise', cSearch, nMax, keyOf, cFirst) : cFirst;
  if (!cPick) {
    const sb = lowriseSetbacks(ctx, 1, fh);
    const hm = heightModel(ctx, ctx.ring);
    // Name what leaves no plate: the rules that trim it when a stack exists, else the setbacks and the slope.
    const named = cSearch.why();
    const why = named
      ? `Not allowed: ${named.charAt(0).toLowerCase()}${named.slice(1)}`
      : `Not allowed: setbacks and the height slope leave no ${MODEL.minPlateLowrise} sq m plate below ${HR.heightThreshold} m.`;
    return { id: 'lowrise', allowed: false, reasons: [why], setbacks: sb, solvedFor: null, footprint: [], pieces: [], hm, stack: null, fill: [], designs: unavailableBoth(env, 'lowrise', [why], hm), stops: [null, null] };
  }
  const chosen = cPick.pick;
  const c = cPick.built;
  const d = c.design.valid ? openDesign(env, c, chosen, cSearch, nMax, entryOf, keyOf) : { design: unavailable(env, 'D', 'Open low-rise', 'lowrise', ['Design D keeps more ground open than design C, and C does not fit here.'], chosen.entry.hm), floors: [], stop: null };
  const e = chosen.entry;
  // The allowed space drawn is C's stack, up to the taller of C and D (D's own setbacks are never smaller, see openDesign).
  const shown = Math.min(e.stack.levels.length, Math.max(chosen.n, d.floors.length));
  const stack: Stack = { levels: e.stack.levels.slice(0, shown), next: e.stack.levels[shown] ? { level: shown + 1, pieces: e.stack.levels[shown].pieces } : e.stack.next };
  const wide = (): Built | string => lowWide(env, c, chosen.n, nMax, entryOf, keyOf);
  return {
    id: 'lowrise',
    wide,
    allowed: c.design.valid,
    reasons: c.design.valid ? [] : c.design.reasons,
    setbacks: e.setbacks,
    solvedFor: { floors: chosen.n, height: chosen.n * fh },
    footprint: e.footprint,
    pieces: e.pieces,
    hm: e.hm,
    stack,
    fill: c.floors,
    designs: [c.design, d.design],
    stops: [c.stop, d.stop],
  };
}

const isOffered = (d: Design): boolean => d.available && d.valid;

/** When fewer than two designs would be offered on both tracks together, D's slot becomes "Low and wide" (or says why not). */
export function lowWideIfAlone(tower: TrackBuild, low: TrackBuild): TrackBuild {
  const count = [...(tower.allowed ? tower.designs : []), ...(low.allowed ? low.designs : [])].filter(isOffered).length;
  if (count >= 2 || !low.wide || !low.allowed || !isOffered(low.designs[0]) || isOffered(low.designs[1])) return low;
  const w = low.wide();
  const c = low.designs[0];
  if (typeof w === 'string') {
    const d = low.designs[1];
    return { ...low, designs: [c, { ...d, reasons: [...d.reasons, w] }] };
  }
  return { ...low, designs: [c, w.design], stops: [low.stops[0], w.stop] };
}

export const WIDE_NAME = 'Low and wide';

/**
 * "Low and wide" (owner's rule, 8 Dec; DECISIONS 61): offered in D's place when fewer than two designs would be
 * offered. The fewest floors that still reach C's floor area with every check passing (a larger plate, a lower
 * building); if no fewer floors reach it, the most floor area on two floors fewer than C. A reason when neither fits.
 */
/** "Low and wide" says first what it was built for, then what limits it. */
function relimit(b: Built, short: string, lead: string): Built {
  const l = b.design.limit;
  b.design.limit = l ? { ...l, short, sentence: `${lead} ${l.sentence}` } : l;
  return b;
}

function lowWide(env: Env, c: Built, cN: number, nMax: number, entryOf: (n: number) => LowEntry, keyOf: (n: number) => string): Built | string {
  const min = MODEL.minPlateLowrise;
  const cd = c.design;
  // C's own setbacks and stack, so the design stays inside the allowed space drawn for the track (a lower
  // building could have narrower setbacks, but the screen and the checks show C's).
  const entry = entryOf(cN);
  const build = (n: number, spread: boolean, hi?: number): { b: Built | null; prep: Prepared | null } => {
    const end: StackEnd = { end: 'slope', rule: 'B-HEIGHT' };
    const slices = entry.stack.levels.slice(0, n).map((l) => l.chosen);
    const prep = fillDraft(env, slices, env.lowCap, min, end, spread ? { hi, spreadTo: env.lowCap.disp, explain: false } : { explain: false });
    if (typeof prep === 'string') return { b: null, prep: null };
    settleEnd(env, { n, gfa: prep.gfa, prep, end, entry, spread }, nMax, keyOf);
    const built = buildDesign(env, 'D', WIDE_NAME, 'lowrise', entry.hm, prep);
    return { b: built.design.valid ? built : null, prep };
  };
  // Reaches C's floor area: as much, or at the limit within the rounding of each floor to the nearest sq m.
  const reaches = (b: Built): boolean => b.design.floorArea >= cd.floorArea || (!!b.stop?.capped && b.design.floorArea >= cd.floorArea - b.design.floorsCount);
  for (let n = 1; n < cN; n++) {
    const usual = build(n, false);
    let b = usual.b && reaches(usual.b) ? usual.b : null;
    // At the limit on full plates the remainder can be too small for another floor: smaller plates on n floors may reach it.
    if (!b && usual.prep?.capped) {
      const spread = build(n, true, usual.prep.t).b;
      if (spread && reaches(spread)) b = spread;
    }
    if (b) {
      const k = b.design.floorsCount;
      return relimit(b, 'Fewest floors for the same area', `The fewest floors that reach design C's ${fmtArea(cd.floorArea)}: ${k} floors instead of ${cN}, on a larger plate.`);
    }
  }
  const make = (n: number): Built | null => build(n, false).b;
  if (cN > 2) {
    const b = make(cN - 2);
    if (b) {
      // Its height is this design's own choice, so the stack's usual end (often the slope) is not named.
      const l = b.design.limit;
      const left = l ? ` ${fmtArea(l.unusedArea)} of the allowed ${fmtArea(env.lowCap.disp)} is not used.` : '';
      b.design.limit = l ? { ...l, short: 'Two floors lower than C', sentence: `No fewer floors reach design C's ${fmtArea(cd.floorArea)}: this is the most floor area on ${cN - 2} floors, two fewer than C.${left}` } : l;
      return b;
    }
  }
  return cN > 1
    ? `No lower building on a larger plate passes every rule here, so design C is the only design offered.`
    : `Design C already stands on one floor, so no lower building is possible.`;
}

/**
 * D, the open low-rise (SPEC 15.G as amended 9 Dec): the low-rise design with the most floor area among those
 * that keep at least max(40% of the plot, the required open space + 10% of the plot) open, found by C's own
 * search with that extra condition. For each floor count its plate never goes deeper than C's, so D never
 * covers more ground than C on the same floors. Not offered when it would be C itself.
 */
function openDesign(env: Env, c: Built, cPick: LowPick, cSearch: LowSearch, nMax: number, entryOf: (n: number) => LowEntry, keyOf: (n: number) => string): Built {
  const keep = openKeep(env);
  const name = 'Open low-rise';
  const hm = cPick.entry.hm;
  const cd = c.design;
  const cKeep = keep(cd.floorArea, Math.max(...cd.floors.map((f) => f.area)));
  if (cd.openProvided >= areaUp(cKeep)) {
    const why = `Design C already keeps ${fmtArea(cd.openProvided)} open, at least the ${fmtArea(areaUp(cKeep))} this design keeps, so it would be the same building as C.`;
    return { design: unavailable(env, 'D', name, 'lowrise', [why], hm), floors: [], stop: null };
  }
  const groundMax = env.plotArea - MODEL.openDesignPlotShare * env.plotArea;
  const upper = (n: number, e: LowEntry): number => {
    let s = 0;
    for (let k = 0; k < n; k++) s += areaR(Math.min(e.stack.levels[k].chosenArea, groundMax) + 1e-3);
    return Math.min(env.lowCap.disp, s, cd.floorArea);
  };
  // Floor counts whose setbacks are those of C or wider, so D stays inside the allowed space drawn for C.
  const allow = (n: number): boolean => n > cPick.n || keyOf(n) === cPick.entry.key;
  const search = lowSearch(env, nMax, entryOf, (n) => ({ keep, hi: cSearch.preps.get(n)?.t }), upper, allow);
  const first = buildFirst(env, 'D', name, search, nMax, keyOf);
  const pick = first && env.aim === 'sellable' && first.built.design.valid ? aimLow(env, 'D', name, search, nMax, keyOf, first, keep) : first;
  if (!pick) return { design: unavailable(env, 'D', name, 'lowrise', [search.why() ?? `Keeping at least ${fmtArea(areaUp(keep(0, 0)))} open leaves no floor plate of the minimum size.`], hm), floors: [], stop: null };
  const dd = pick.built.design;
  if (dd.valid && dd.floorArea === cd.floorArea && dd.groundCoverage === cd.groundCoverage) {
    return { design: unavailable(env, 'D', name, 'lowrise', [`Keeping more ground open gives the same building as design C here.`], pick.pick.entry.hm), floors: [], stop: null };
  }
  return pick.built;
}

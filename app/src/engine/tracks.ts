// The two tracks (SPEC 4, 15.C, 15.E) and their designs.

import { MODEL, RULES } from '../rules';
import { finishDesign, unavailable } from './checks';
import type { Env } from './env';
import { fillDraft, insetDraft, slimDraft } from './design';
import type { Prepared, StackEnd, Stop } from './design';
import { mpolyArea, mpolyPoints } from './geom';
import type { MPoly, Poly } from './geom';
import { heightModel } from './height';
import type { HeightModel } from './height';
import { facade } from './measure';
import { openPlate } from './morph';
import { cornerSplays, footprintOf, lowriseSetbacks, towerSetbacks } from './setbacks';
import type { EdgeRule } from './setbacks';
import { buildStack } from './stack';
import type { Stack } from './stack';
import { areaR, fmtM2, h1 } from './round';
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
}

interface Built {
  design: Design;
  floors: Poly[];
  stop: Stop | null;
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
  for (const shift of shifts) {
    const d = make(shift);
    if (typeof d === 'string') {
      firstWhy = firstWhy ?? d;
      break;
    }
    // After the first failure, a plate whose road-facing line fails is skipped without the full checklist
    // (that row would fail it): the scan only needs the first full failure, for the reason.
    if (failed && d.floors.length && !facade(env, d.floors[0]).pass) continue;
    const design = finishDesign(env, { id, name, track, floors: d.floors, podiumFloors: d.podiumFloors, stop: d.stop, hm, reasons: [], notes: d.notes, pushed: null });
    if (design.valid) return { design, floors: d.floors, stop: d.stop };
    failed = failed ?? design;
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
  const a = buildDesign(env, 'A', 'Full block', 'tower', hm, fillDraft(env, slices, cap, MODEL.minPlateTower, { end: 'slope', rule: 'B-HEIGHT' }));
  const b = buildDesign(env, 'B', 'Straight tower', 'tower', hm, slimDraft(env, slices, cap, MODEL.minPlateTower));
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

export function lowriseTrack(env: Env): TrackBuild {
  const ctx = env.ctx;
  const fh = env.input.floorHeight;
  let nMax = 0;
  while (h1((nMax + 1) * fh) < HR.heightThreshold) nMax++;
  const splays = cornerSplays(ctx);
  const cache = new Map<string, { footprint: MPoly; pieces: MPoly; hm: HeightModel; stack: Stack }>();
  let best: { n: number; gfa: number; prep: Prepared; end: StackEnd; key: string; setbacks: EdgeRule[]; footprint: MPoly; pieces: MPoly; hm: HeightModel; stack: Stack } | null = null;
  const keys: string[] = [];
  for (let n = 1; n <= nMax; n++) {
    const setbacks = lowriseSetbacks(ctx, n, n * fh);
    const key = setbacks.map((s) => s.distance.toFixed(4)).join('|');
    keys[n] = key;
    let entry = cache.get(key);
    if (!entry) {
      const footprint = footprintOf(ctx, setbacks, splays);
      const hm = heightModel(ctx, mpolyPoints(footprint).length ? mpolyPoints(footprint) : ctx.ring);
      const pieces = openPlate(footprint);
      entry = { footprint, pieces, hm, stack: buildStack(pieces, hm, fh, env.input.roofAllowance, MODEL.minPlateLowrise, nMax) };
      cache.set(key, entry);
    }
    if (entry.stack.levels.length < n) continue;
    // Skip n when it cannot beat the best so far: the trimmed stack's shown total is at most the cap and at
    // most the sum of the untrimmed slices' shown areas (trimming only shrinks a slice).
    if (best && upperGfa(entry.stack, n, env.lowCap.disp) <= best.gfa) continue;
    // Why the stack ends at n floors is settled once the best n is known (the object is read when the design is built).
    const end: StackEnd = { end: 'slope', rule: 'B-HEIGHT' };
    const prep = fillDraft(env, entry.stack.levels.slice(0, n).map((l) => l.chosen), env.lowCap, MODEL.minPlateLowrise, end);
    if (typeof prep === 'string') continue;
    if (!best || prep.gfa > best.gfa) best = { n, gfa: prep.gfa, prep, end, key, setbacks, footprint: entry.footprint, pieces: entry.pieces, hm: entry.hm, stack: entry.stack };
  }
  const top = best;
  if (top) {
    if (top.n === nMax) {
      top.end.end = 'lowriseCeiling';
      top.end.rule = 'B-HR';
    } else if (keys[top.n + 1] !== top.key) {
      // One more storey changes the setbacks: name the rule of the first edge whose setback grows.
      const next = lowriseSetbacks(ctx, top.n + 1, (top.n + 1) * fh);
      const grown = next.findIndex((s, i) => s.distance > top.setbacks[i].distance + 1e-9);
      top.end.end = 'setbacks';
      top.end.rule = grown >= 0 ? next[grown].ruleIds[0] : 'B-SIDE-BKK';
    }
  }
  if (!best) {
    const sb = lowriseSetbacks(ctx, 1, fh);
    const hm = heightModel(ctx, ctx.ring);
    const why = `Not allowed: setbacks, the height slope and open space leave no ${MODEL.minPlateLowrise} sq m plate below ${HR.heightThreshold} m.`;
    return { id: 'lowrise', allowed: false, reasons: [why], setbacks: sb, solvedFor: null, footprint: [], pieces: [], hm, stack: null, fill: [], designs: unavailableBoth(env, 'lowrise', [why], hm), stops: [null, null] };
  }
  const chosen = best;
  const c = buildDesign(env, 'C', 'Low-rise', 'lowrise', chosen.hm, chosen.prep);
  const d = c.design.valid
    ? buildDesign(env, 'D', 'Open low-rise', 'lowrise', chosen.hm, (() => { const d = insetDraft(env, c.floors, MODEL.minPlateLowrise); return typeof d === 'string' ? d : { build: () => d, gfa: d.gfaDisp, range: null, t: 0 }; })())
    : { design: unavailable(env, 'D', 'Open low-rise', 'lowrise', ['Design D is design C set back for more open space, and C does not fit here.'], chosen.hm), floors: [], stop: null };
  const stack: Stack = { levels: chosen.stack.levels.slice(0, chosen.n), next: chosen.stack.levels[chosen.n] ? { level: chosen.n + 1, pieces: chosen.stack.levels[chosen.n].pieces } : chosen.stack.next };
  return {
    id: 'lowrise',
    allowed: c.design.valid,
    reasons: c.design.valid ? [] : c.design.reasons,
    setbacks: chosen.setbacks,
    solvedFor: { floors: chosen.n, height: chosen.n * fh },
    footprint: chosen.footprint,
    pieces: chosen.pieces,
    hm: chosen.hm,
    stack,
    fill: c.floors,
    designs: [c.design, d.design],
    stops: [c.stop, d.stop],
  };
}

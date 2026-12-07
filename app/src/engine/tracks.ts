// The two tracks (SPEC 4, 15.C, 15.E) and their designs.

import { MODEL, RULES } from '../rules';
import { finishDesign, unavailable } from './checks';
import type { Env } from './env';
import { fillDraft, insetDraft, slimDraft } from './design';
import type { Prepared } from './design';
import { mpolyArea, mpolyPoints } from './geom';
import type { MPoly, Poly } from './geom';
import { heightModel } from './height';
import type { HeightModel } from './height';
import { openPlate } from './morph';
import { cornerSplays, footprintOf, lowriseSetbacks, towerSetbacks } from './setbacks';
import type { EdgeRule } from './setbacks';
import { buildStack } from './stack';
import type { Stack } from './stack';
import { fmtM2, h1 } from './round';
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
}

/** Build a design, nudging the rear trim a little further if the final check finds a rounding edge case. */
function buildDesign(env: Env, id: DesignId, name: string, track: TrackId, hm: HeightModel, prepared: Prepared | string): { design: Design; floors: Poly[] } {
  if (typeof prepared === 'string') return { design: unavailable(env, id, name, track, [prepared], hm), floors: [] };
  const make = prepared.build;
  let last: { design: Design; floors: Poly[] } | null = null;
  for (const shift of RETRY_SHIFTS) {
    const d = make(shift);
    if (typeof d === 'string') return last ?? { design: unavailable(env, id, name, track, [d], hm), floors: [] };
    const design = finishDesign(env, { id, name, track, floors: d.floors, podiumFloors: d.podiumFloors, limit: d.limit, hm, reasons: [], notes: d.notes, pushed: null });
    last = { design, floors: d.floors };
    if (design.valid) return last;
  }
  const failed = last as { design: Design; floors: Poly[] };
  const rows = failed.design.checklist.filter((c) => c.pass === false).map((c) => `${c.label}: ${c.note || c.provided}`);
  return { design: { ...failed.design, reasons: [`Fails its own checklist: ${rows.join('; ')}`] }, floors: failed.floors };
}

function unavailableBoth(env: Env, track: TrackId, reasons: string[], hm: HeightModel): Design[] {
  return track === 'tower'
    ? [unavailable(env, 'A', 'Full block', 'tower', reasons, hm), unavailable(env, 'B', 'Slim tower', 'tower', reasons, hm)]
    : [unavailable(env, 'C', 'Low-rise', 'lowrise', reasons, hm), unavailable(env, 'D', 'Open low-rise', 'lowrise', reasons, hm)];
}

export function towerTrack(env: Env): TrackBuild {
  const ctx = env.ctx;
  const setbacks = towerSetbacks(ctx, env.input.fireLanePlanted);
  const base: TrackBuild = { id: 'tower', allowed: false, reasons: [], setbacks, solvedFor: null, footprint: [], pieces: [], hm: null, stack: null, fill: [], designs: [] };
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
  const a = buildDesign(env, 'A', 'Full block', 'tower', hm, fillDraft(env, slices, cap, MODEL.minPlateTower));
  const b = buildDesign(env, 'B', 'Slim tower', 'tower', hm, slimDraft(env, slices, cap, MODEL.minPlateTower));
  if (b.design.available && a.design.available && sameFloors(a.floors, b.floors)) b.design.notes.push('Same as A on this plot: the height slope never narrows the plate before the cap.');
  return { ...base, allowed: true, footprint, pieces, hm, stack, fill: a.floors, designs: [a.design, b.design] };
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
  let best: { n: number; gfa: number; prep: Prepared; setbacks: EdgeRule[]; footprint: MPoly; pieces: MPoly; hm: HeightModel; stack: Stack } | null = null;
  for (let n = 1; n <= nMax; n++) {
    const setbacks = lowriseSetbacks(ctx, n, n * fh);
    const key = setbacks.map((s) => s.distance.toFixed(4)).join('|');
    let entry = cache.get(key);
    if (!entry) {
      const footprint = footprintOf(ctx, setbacks, splays);
      const hm = heightModel(ctx, mpolyPoints(footprint).length ? mpolyPoints(footprint) : ctx.ring);
      const pieces = openPlate(footprint);
      entry = { footprint, pieces, hm, stack: buildStack(pieces, hm, fh, env.input.roofAllowance, MODEL.minPlateLowrise, nMax) };
      cache.set(key, entry);
    }
    if (entry.stack.levels.length < n) continue;
    const prep = fillDraft(env, entry.stack.levels.slice(0, n).map((l) => l.chosen), env.lowCap, MODEL.minPlateLowrise);
    if (typeof prep === 'string') continue;
    if (!best || prep.gfa > best.gfa) best = { n, gfa: prep.gfa, prep, setbacks, footprint: entry.footprint, pieces: entry.pieces, hm: entry.hm, stack: entry.stack };
  }
  if (!best) {
    const sb = lowriseSetbacks(ctx, 1, fh);
    const hm = heightModel(ctx, ctx.ring);
    const why = `Not allowed: setbacks, the height slope and open space leave no ${MODEL.minPlateLowrise} sq m plate below ${HR.heightThreshold} m.`;
    return { id: 'lowrise', allowed: false, reasons: [why], setbacks: sb, solvedFor: null, footprint: [], pieces: [], hm, stack: null, fill: [], designs: unavailableBoth(env, 'lowrise', [why], hm) };
  }
  const chosen = best;
  const c = buildDesign(env, 'C', 'Low-rise', 'lowrise', chosen.hm, chosen.prep);
  const d = c.design.valid
    ? buildDesign(env, 'D', 'Open low-rise', 'lowrise', chosen.hm, (() => { const d = insetDraft(env, c.floors, MODEL.minPlateLowrise); return typeof d === 'string' ? d : { build: () => d, gfa: d.gfaDisp }; })())
    : { design: unavailable(env, 'D', 'Open low-rise', 'lowrise', ['Design C is not available.'], chosen.hm), floors: [] };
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
  };
}

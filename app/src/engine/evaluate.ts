// Entry point: evaluate(input, site) -> EngineResult. Pure, deterministic, never throws.

import { MODEL, RULES, THAI_UNITS } from '../rules';
import type { EngineInput, EngineSite } from '../types';
import { bonusCondition, mpolyToLngLat, polyToLngLat, unavailable } from './checks';
import { difference, intersect } from './clipper';
import type { Stop } from './design';
import { buildEnv } from './env';
import type { Cap, Env } from './env';
import { mpolyArea, polyArea } from './geom';
import type { MPoly } from './geom';
import { heightAtSetback } from './height';
import { ruleRows } from './rows';
import { areaDown, areaR, fmtInt, h1, r2 } from './round';
import { lowriseTrack, lowWideIfAlone, towerTrack } from './tracks';
import type { TrackBuild } from './tracks';
import type { Attribution, BonusFacts, Design, EngineResult, Limit, Note, PlotFacts, Problem, TrackId, TrackResult } from './types';
import { validate } from './validate';

/** The reason a tower-track design that is neither high-rise nor extra-large is not offered (break-test defect 8). */
export const SMALL_TOWER_REASON = 'The tower rules leave too little here; see the low-rise designs.';
const SMALL_TOWER_LABEL = 'Low building under tower setbacks';

function invalid(input: EngineInput, problems: Problem[]): EngineResult {
  return { status: 'invalid', problems, notes: [], input, origin: null, stations: [], plot: null, rules: [], tracks: null, attribution: null, attributionByTrack: null, bonus: null, designs: [] };
}

function plotFacts(env: Env): PlotFacts {
  const ctx = env.ctx;
  const wahPerRai = THAI_UNITS.sqmPerRai / THAI_UNITS.sqmPerWah;
  const wahPerNgan = THAI_UNITS.sqmPerNgan / THAI_UNITS.sqmPerWah;
  const tenths = Math.round((env.plotArea / THAI_UNITS.sqmPerWah) * 10);
  const rai = Math.floor(tenths / (wahPerRai * 10));
  const ngan = Math.floor((tenths - rai * wahPerRai * 10) / (wahPerNgan * 10));
  const wah = (tenths - rai * wahPerRai * 10 - ngan * wahPerNgan * 10) / 10;
  const byOrig = ctx.edges.slice().sort((a, b) => a.orig - b.orig);
  return {
    area: env.plotArea,
    rai,
    ngan,
    wah,
    raiNganWah: `${rai}-${ngan}-${wah.toFixed(1)}`,
    perimeter: r2(ctx.perimeter),
    edges: byOrig.map((e) => ({ index: e.orig, length: r2(e.length), kind: e.kind, roadKey: e.roadKey, roadName: e.roadName, width: e.width, plannedWidth: e.plannedWidth })),
    frontages: ctx.chains.map((c) => {
      const road = ctx.roads.find((r) => r.key === c.roadKey);
      return { roadKey: c.roadKey, roadName: road?.name ?? null, width: road?.width ?? 0, edgeIndices: c.edges.map((i) => ctx.edges[i].orig), length: r2(c.length) };
    }),
  };
}

/** Rule ids that limit a design, from what stopped it: the primary limit and anything else that ended the stack. */
export function causesOf(stop: Stop | null, cap: Cap, design: Design | null): string[] {
  if (!stop || !design || !design.available) return [];
  const out: string[] = [];
  if (stop.capped) out.push(cap.ruleId, 'Z-FAR');
  if (stop.trim === 'openSpace') out.push(design.openSpace.ruleId);
  if (stop.trim === 'planted') out.push('Z-GREEN', design.openSpace.ruleId);
  if (stop.trim === 'facade') out.push('B-FACADE');
  if (stop.end) out.push(stop.end.rule);
  if (stop.choice) out.push(design.openSpace.ruleId);
  return [...new Set(out)];
}

/** The design that stands for a track: its fill design when offered, else its other offered design. */
function fillIndex(t: TrackBuild): number {
  const k = t.designs.findIndex((d) => d.available && d.valid);
  return k < 0 ? 0 : k;
}

function trackLimit(env: Env, t: TrackBuild): Limit | null {
  if (!t.allowed) {
    if (t.id === 'tower' && t.stack && !t.stack.levels.length) {
      return { kind: 'setbacks', ruleId: 'B-HR-SB', sentence: t.reasons[0] ?? '', short: 'Tower setbacks leave no floor', unusedArea: env.towerCap.disp };
    }
    return null;
  }
  return t.designs[fillIndex(t)].limit;
}

function trackResult(env: Env, t: TrackBuild, causes: string[]): TrackResult {
  const fh = env.input.floorHeight;
  const levels = t.stack?.levels ?? [];
  const k = fillIndex(t);
  const fill = t.designs[k];
  const cap = t.id === 'tower' ? env.towerCap : env.lowCap;
  const reached = t.allowed && fill.available && (t.stops[k]?.capped ?? false);
  const binding: string[] = t.allowed ? [...new Set([t.id === 'tower' ? 'B-HR-SB' : 'B-SB-ROAD', ...causes])] : [];
  const ground = t.fill[0] ?? null;
  const governing = t.hm?.mode === 'wider' ? t.hm.parts[0].road : null;
  const roads = governing ? [governing] : env.ctx.roads;
  return {
    id: t.id,
    allowed: t.allowed,
    reasons: t.reasons,
    setbacks: t.setbacks.map((s, i) => ({ edgeIndex: env.ctx.edges[i].orig, distance: r2(s.distance), ruleIds: s.ruleIds })).sort((a, b) => a.edgeIndex - b.edgeIndex),
    setbacksForHeight: t.solvedFor ? h1(t.solvedFor.height) : null,
    footprint: mpolyToLngLat(env, t.pieces),
    footprintArea: areaR(mpolyArea(t.pieces)),
    footprintPieces: t.pieces.length,
    slices: levels.map((l) => ({ level: l.level, base: h1(l.base), top: h1(l.top), polygons: mpolyToLngLat(env, l.pieces), area: areaR(l.piecesArea) })),
    groundPlate: ground ? polyToLngLat(env, ground) : null,
    groundPlateArea: ground ? areaR(polyArea(ground)) : null,
    cap: cap.disp,
    capLevel: reached ? { level: fill.floorsCount, height: h1(fill.floorsCount * fh) } : null,
    heightMode: t.hm?.mode ?? null,
    heightAtSetbackLine: roads.map((road) => ({ roadKey: road.key, roadName: road.name, height: h1(heightAtSetback(road, t.setbacks[road.edges[0]].distance)) })),
    binding,
    limit: trackLimit(env, t),
    governingRoadKey: governing?.key ?? null,
  };
}

function attribution(env: Env, t: TrackBuild): Attribution | null {
  if (!t.stack || !t.stack.levels.length) return null;
  const fh = env.input.floorHeight;
  const span = (level: number): { base: number; top: number } => ({ base: h1((level - 1) * fh), top: h1(level * fh) });
  const plot: MPoly = [[env.ctx.ring]];
  const F = t.footprint;
  const levels = t.stack.levels;
  const O = t.pieces;
  const all = t.stack.next ? [...levels, t.stack.next] : levels;
  const height = all
    .filter((l) => l.pieces !== O)
    .map((l) => ({ level: l.level, ...span(l.level), polygons: mpolyToLngLat(env, difference(O, l.pieces)) }))
    .filter((r) => r.polygons.length > 0);
  const ground = t.fill[0];
  const area: Attribution['area'] = [];
  if (ground) {
    for (const l of levels) {
      const k = l.level;
      if (k < t.fill.length) continue;
      const within = intersect([l.chosen], [ground]);
      const lost = k === t.fill.length ? difference(within, [t.fill[k - 1]]) : within;
      const kept = lost.filter((p) => polyArea(p) >= MODEL.minPieceArea);
      if (kept.length) area.push({ level: k, ...span(k), polygons: mpolyToLngLat(env, kept) });
    }
  }
  return {
    track: t.id,
    setback: mpolyToLngLat(env, difference(plot, F)),
    height,
    area,
    open: ground ? mpolyToLngLat(env, difference(t.pieces, [ground])) : [],
  };
}

const emptyAttribution = (track: TrackId): Attribution => ({ track, setback: [], height: [], area: [], open: [] });

function notesFor(env: Env, tower: TrackBuild, low: TrackBuild): Note[] {
  const notes: Note[] = [];
  for (const t of [tower, low]) {
    if (t.pieces.length > 1) notes.push({ code: 'footprint-split', message: `The ${t.id === 'tower' ? 'tower' : 'low-rise'} footprint splits into ${t.pieces.length} pieces; all are shown and the designs use the largest.` });
  }
  for (const r of env.ctx.roads) {
    if (r.widen > 0) notes.push({ code: 'planned-road', message: `${r.name ?? 'This road'} is planned at ${r.plannedWidth} m: setbacks and the fire lane are measured from the planned line; frontage tests and the height slope use today's ${r.width} m.` });
  }
  for (const reason of env.towerCap.reasons) notes.push({ code: 'cap', message: reason });
  if (env.officeUse.applies && env.officeUse.nearLimit) notes.push({ code: 'station-near-limit', message: `The nearest station is close to the ${RULES['Z-USE-OFFICE'].params.stationRadius} m limit, measured to the station point: check on site.` });
  return notes;
}

/**
 * A tower-track design that is neither high-rise nor extra-large is a low building checked under the low-rise
 * rules: it is not offered as a tower when a low-rise design is offered, and is labelled for what it is when none is.
 */
export function settleSmallTowers(env: Env, tower: TrackBuild, low: TrackBuild): TrackBuild {
  if (!tower.allowed || !tower.hm) return tower;
  const hm = tower.hm;
  const lowOffered = low.designs.some((d) => d.available && d.valid);
  const stops = tower.stops.slice();
  let dropped = false;
  const designs = tower.designs.map((d, i) => {
    if (!d.available || d.highRise || d.extraLarge) return d;
    if (lowOffered) {
      stops[i] = null;
      dropped = true;
      return unavailable(env, d.id, d.name, 'tower', [SMALL_TOWER_REASON], hm);
    }
    return { ...d, classLabel: SMALL_TOWER_LABEL, notes: [...d.notes, 'Neither high-rise nor extra-large: a low building that keeps the tower setbacks, offered because no low-rise design fits.'] };
  });
  if (!dropped) return { ...tower, designs };
  // The track stays allowed (its frontage and setbacks permit a tower); the dropped designs carry the reason.
  return { ...tower, designs, stops, fill: designs[0].available ? tower.fill : [] };
}

/**
 * A track that is allowed but offers no design says why in plain words (the tower's frontage and setbacks can
 * allow a tower while every tower design is dropped as too small or fails a rule).
 */
export function explainEmpty(t: TrackBuild): TrackBuild {
  if (!t.allowed || t.reasons.length || t.designs.some((d) => d.available && d.valid)) return t;
  const what = t.id === 'tower' ? 'A tower is allowed here by its frontage and setbacks, but no tower design is offered.' : 'No low-rise design is offered.';
  if (t.id === 'tower' && t.designs.every((d) => d.reasons.includes(SMALL_TOWER_REASON))) {
    return { ...t, reasons: [`${what} Under the tower rules each design stays under ${RULES['B-HR'].params.heightThreshold} m and under ${fmtInt(RULES['B-XL'].params.areaThreshold)} sq m, so it would be a low building, not a tower. See the low-rise designs.`] };
  }
  const own = t.designs.filter((d) => d.reasons.length);
  const distinct = [...new Set(own.map((d) => d.reasons[0]))];
  const why = distinct.length === 1 ? distinct[0] : own.map((d) => `${d.name}: ${d.reasons[0]}`).join(' ');
  return { ...t, reasons: [`${what} ${why}`.trim()] };
}

function bonusFacts(env: Env): BonusFacts | null {
  const pct = env.input.bonusPct;
  if (pct <= 0) return null;
  const plain = areaDown(env.zone.far * env.plotArea);
  return { pct, route: env.input.bonusRoute, extraArea: areaDown(env.farRatio * env.plotArea) - plain, condition: bonusCondition(env, plain) };
}

/**
 * A bonus that buys a design nothing says so (DECISIONS 64): with the bonus applied, a design whose floor area
 * is no more than the cap without it gains nothing from the bonus, and its limit names the rule that stops it.
 */
function bonusUnused(env: Env, designs: Design[], stops: (Stop | null)[]): Design[] {
  const pct = env.input.bonusPct;
  if (pct <= 0) return designs;
  const plain = areaDown(env.zone.far * env.plotArea);
  return designs.map((d, i) => {
    if (!d.available || !d.valid || d.floorArea > plain || !d.limit) return d;
    const rule = (RULES as Record<string, { label: string } | undefined>)[d.limit.ruleId]?.label;
    const why = stops[i]?.choice ? 'It keeps more ground open than the rules ask, by choice.' : rule ? `Rule that stops it: ${rule}.` : `${d.limit.short}.`;
    const line = `The ${pct}% bonus adds no floor area to this design: it stops at ${fmtInt(d.floorArea)} sq m, ${d.floorArea === plain ? 'exactly' : 'under'} the ${fmtInt(plain)} sq m allowed without the bonus. ${why}`;
    return { ...d, notes: [line, ...d.notes] };
  });
}

export function evaluate(input: EngineInput, site: EngineSite): EngineResult {
  let problems: Problem[];
  try {
    problems = validate(input, site);
  } catch (e) {
    return invalid(input, [{ code: 'geometry-failed', message: `The outline could not be checked (${e instanceof Error ? e.message : 'unknown error'}).` }]);
  }
  if (problems.length) return invalid(input, problems);
  try {
    // A bonus is applied only once its route is chosen; until then the result stands without it (DECISIONS 63).
    const env = buildEnv(input.bonusPct > 0 && input.bonusRoute === 'none' ? { ...input, bonusPct: 0 } : input, site);
    const low0 = lowriseTrack(env);
    const tower0 = settleSmallTowers(env, towerTrack(env), low0);
    const offered = (t: TrackBuild): boolean => t.allowed && t.designs.some((d) => d.available && d.valid);
    const low = explainEmpty(lowWideIfAlone(tower0, low0));
    const tower = explainEmpty(tower0);
    const main = offered(tower) || (tower.allowed && !offered(low)) ? tower : low;
    const causes = {
      tower: tower.allowed ? causesOf(tower.stops[fillIndex(tower)], env.towerCap, tower.designs[fillIndex(tower)]) : [],
      lowrise: low.allowed ? causesOf(low.stops[fillIndex(low)], env.lowCap, low.designs[fillIndex(low)]) : [],
    };
    const attrTower = attribution(env, tower);
    const attrLow = attribution(env, low);
    return {
      status: 'ok',
      problems: [],
      notes: notesFor(env, tower, low),
      input,
      origin: env.ctx.proj.origin,
      stations: site.stations,
      plot: plotFacts(env),
      rules: ruleRows(env, tower, low, causes, main.id),
      tracks: { tower: trackResult(env, tower, causes.tower), lowrise: trackResult(env, low, causes.lowrise) },
      attribution: main === tower ? attrTower : attrLow,
      attributionByTrack: { tower: attrTower ?? emptyAttribution('tower'), lowrise: attrLow ?? emptyAttribution('lowrise') },
      bonus: bonusFacts(env),
      designs: bonusUnused(env, [...tower.designs, ...low.designs], [...tower.stops, ...low.stops]),
    };
  } catch (e) {
    return invalid(input, [
      { code: 'geometry-failed', message: `The geometry could not be computed for this outline (${e instanceof Error ? e.message : 'unknown error'}). Move a corner slightly; the last good result stays on screen.` },
    ]);
  }
}

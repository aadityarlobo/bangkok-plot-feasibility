// Entry point: evaluate(input, site) -> EngineResult. Pure, deterministic, never throws.

import { MODEL, RULES, THAI_UNITS } from '../rules';
import type { EngineInput, EngineSite } from '../types';
import { mpolyToLngLat, polyToLngLat } from './checks';
import { difference, intersect } from './clip';
import { buildEnv } from './env';
import type { Env } from './env';
import { mpolyArea, polyArea } from './geom';
import type { MPoly } from './geom';
import { heightAtSetback } from './height';
import { ruleRows } from './rows';
import { areaR, h1, r2 } from './round';
import { lowriseTrack, towerTrack } from './tracks';
import type { TrackBuild } from './tracks';
import type { Attribution, EngineResult, Note, PlotFacts, Problem, TrackResult } from './types';
import { validate } from './validate';

function invalid(input: EngineInput, problems: Problem[]): EngineResult {
  return { status: 'invalid', problems, notes: [], input, origin: null, stations: [], plot: null, rules: [], tracks: null, attribution: null, designs: [] };
}

function plotFacts(env: Env): PlotFacts {
  const ctx = env.ctx;
  const wahPerRai = THAI_UNITS.sqmPerRai / THAI_UNITS.sqmPerWah;
  const wahPerNgan = THAI_UNITS.sqmPerNgan / THAI_UNITS.sqmPerWah;
  const tenths = Math.round((ctx.area / THAI_UNITS.sqmPerWah) * 10);
  const rai = Math.floor(tenths / (wahPerRai * 10));
  const ngan = Math.floor((tenths - rai * wahPerRai * 10) / (wahPerNgan * 10));
  const wah = (tenths - rai * wahPerRai * 10 - ngan * wahPerNgan * 10) / 10;
  const byOrig = ctx.edges.slice().sort((a, b) => a.orig - b.orig);
  return {
    area: areaR(ctx.area),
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

function trackResult(env: Env, t: TrackBuild): TrackResult {
  const fh = env.input.floorHeight;
  const levels = t.stack?.levels ?? [];
  const fill = t.designs[0];
  const cap = t.id === 'tower' ? env.towerCap : env.lowCap;
  const reached = fill.available && fill.limit === 'cap';
  const binding: string[] = [];
  if (t.allowed) {
    binding.push(t.id === 'tower' ? 'B-HR-SB' : 'B-SB-ROAD');
    binding.push(reached ? 'Z-FAR' : 'B-HEIGHT');
    if (fill.available && levels.length && fill.groundCoverage < areaR(levels[0].chosenArea)) binding.push('Z-GREEN');
  }
  const ground = t.fill[0] ?? null;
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
    heightAtSetbackLine: env.ctx.roads.map((road) => ({ roadKey: road.key, roadName: road.name, height: h1(heightAtSetback(road, t.setbacks[road.edges[0]].distance)) })),
    binding,
  };
}

function attribution(env: Env, t: TrackBuild): Attribution | null {
  if (!t.stack || !t.stack.levels.length) return null;
  const plot: MPoly = [[env.ctx.ring]];
  const F = t.footprint;
  const levels = t.stack.levels;
  const O = t.pieces;
  const all = t.stack.next ? [...levels, t.stack.next] : levels;
  const height = all.filter((l) => l.pieces !== O).map((l) => ({ level: l.level, polygons: mpolyToLngLat(env, difference(O, l.pieces)) })).filter((r) => r.polygons.length > 0);
  const ground = t.fill[0];
  const area: { level: number; polygons: ReturnType<typeof mpolyToLngLat> }[] = [];
  if (ground) {
    for (const l of levels) {
      const k = l.level;
      if (k < t.fill.length) continue;
      const within = intersect([l.chosen], [ground]);
      const lost = k === t.fill.length ? difference(within, [t.fill[k - 1]]) : within;
      const kept = lost.filter((p) => polyArea(p) >= MODEL.minPieceArea);
      if (kept.length) area.push({ level: k, polygons: mpolyToLngLat(env, kept) });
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

export function evaluate(input: EngineInput, site: EngineSite): EngineResult {
  let problems: Problem[];
  try {
    problems = validate(input, site);
  } catch (e) {
    return invalid(input, [{ code: 'geometry-failed', message: `The outline could not be checked (${e instanceof Error ? e.message : 'unknown error'}).` }]);
  }
  if (problems.length) return invalid(input, problems);
  try {
    const env = buildEnv(input, site);
    const tower = towerTrack(env);
    const low = lowriseTrack(env);
    const main = tower.allowed ? tower : low;
    return {
      status: 'ok',
      problems: [],
      notes: notesFor(env, tower, low),
      input,
      origin: env.ctx.proj.origin,
      stations: site.stations,
      plot: plotFacts(env),
      rules: ruleRows(env, tower, low),
      tracks: { tower: trackResult(env, tower), lowrise: trackResult(env, low) },
      attribution: attribution(env, main),
      designs: [...tower.designs, ...low.designs],
    };
  } catch (e) {
    return invalid(input, [
      { code: 'geometry-failed', message: `The geometry could not be computed for this outline (${e instanceof Error ? e.message : 'unknown error'}). Move a corner slightly; the last good result stays on screen.` },
    ]);
  }
}

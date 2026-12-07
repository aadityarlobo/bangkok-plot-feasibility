// The export model: one chosen design turned into plain local geometry in metres, plus the figures every
// file carries. Shared by the IFC, DXF and OBJ writers. No React, map or DOM.
//
// Frame: x east, y north, z up, in metres. The engine's own projection (centred on result.origin) is used and
// then shifted so the plot's first corner is (0, 0); a shift keeps every area exactly as the engine measures it.

import { makeProjection } from '../engine/project';
import { fmt1, fmt2, fmtInt } from '../engine/round';
import type { Design, EngineResult, LngLatMulti, LngLatPolygon } from '../engine/types';
import type { LngLat } from '../types';

export type XY = [number, number];
/** Outer ring (counter-clockwise) then holes (clockwise); rings are not closed. */
export type Part = XY[][];

export interface Level {
  level: number;
  base: number;
  top: number;
  parts: Part[];
}

export interface FloorLevel extends Level {
  /** The engine's plate area for this floor, whole sq m. */
  area: number;
}

export interface ExportMeta {
  preparedOn?: string;
  link?: string;
}

export interface Fact {
  label: string;
  value: string;
}

export interface ExportModel {
  designId: string;
  designName: string;
  /** Plot's first corner, [longitude, latitude]: the local origin. */
  origin: LngLat;
  plot: Part;
  /** The buildable footprint for the design's track: the line the building must stay behind. */
  setback: Part[];
  floors: FloorLevel[];
  planted: Part[];
  fireLane: Part[];
  /** The allowed space per level for the design's track (an envelope, not a design). */
  allowed: Level[];
  /** Figures, in display precision. */
  floorArea: number;
  floorCount: number;
  heightRoofDeck: number;
  heightWithRoof: number;
  far: number;
  plotArea: number;
  facts: Fact[];
}

export const TOOL_NAME = 'Bangkok plot feasibility';
export const STATUS_SENTENCE = 'Feasibility study, not a permit drawing.';
/** Coordinates are written to 0.01 mm. */
export const COORD_DECIMALS = 5;

function signedArea(r: readonly XY[]): number {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i];
    const b = r[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export const ringArea = signedArea;
export const partArea = (p: Part): number => p.reduce((s, r) => s + signedArea(r), 0);
export const partsArea = (ps: readonly Part[]): number => ps.reduce((s, p) => s + partArea(p), 0);

const snap = (x: number): number => {
  const k = 10 ** COORD_DECIMALS;
  const v = Math.round(x * k) / k;
  return v === 0 ? 0 : v;
};

/** Snapped to the written precision, without repeated or closing points, and oriented (outer CCW, holes CW). */
function cleanRing(r: XY[], outer: boolean): XY[] | null {
  const out: XY[] = [];
  for (const p of r) {
    const q: XY = [snap(p[0]), snap(p[1])];
    const last = out[out.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < 3) return null;
  const a = signedArea(out);
  if (Math.abs(a) < 1e-9) return null;
  if ((a > 0) !== outer) out.reverse();
  return out;
}

function cleanPart(rings: XY[][]): Part | null {
  const outer = rings[0] ? cleanRing(rings[0], true) : null;
  if (!outer) return null;
  const holes = rings.slice(1).map((r) => cleanRing(r, false)).filter((r): r is XY[] => r !== null);
  return [outer, ...holes];
}

function designOf(result: EngineResult, designId: string): Design {
  if (result.status !== 'ok' || !result.origin || !result.plot || !result.tracks) throw new Error('This result has no valid plot to export.');
  const design = result.designs.find((d) => d.id === designId);
  if (!design) throw new Error(`There is no design ${designId} in this result.`);
  if (!design.available || design.floors.length === 0) throw new Error(`Design ${designId} could not be built, so there is nothing to export.`);
  return design;
}

export function buildModel(result: EngineResult, designId: string, meta: ExportMeta = {}): ExportModel {
  const design = designOf(result, designId);
  // designOf has checked these.
  const origin0 = result.origin as LngLat;
  const plotFacts = result.plot as NonNullable<EngineResult['plot']>;
  const tracks = result.tracks as NonNullable<EngineResult['tracks']>;

  const proj = makeProjection(origin0);
  const first = result.input.plot[0];
  const o = proj.toLocal(first);
  const local = (p: LngLat): XY => {
    const q = proj.toLocal(p);
    return [q[0] - o[0], q[1] - o[1]];
  };
  const polygon = (p: LngLatPolygon): Part | null => cleanPart(p.map((r) => r.map(local)));
  const multi = (m: LngLatMulti): Part[] => m.map(polygon).filter((p): p is Part => p !== null);

  const plot = cleanPart([result.input.plot.map(local)]);
  if (!plot) throw new Error('The plot outline is too small to export.');
  const track = tracks[design.track];

  const floors: FloorLevel[] = design.floors.map((f) => ({ level: f.level, base: f.base, top: f.top, parts: multi(f.polygons), area: f.area }));
  const allowed: Level[] = track.allowed ? track.slices.map((s) => ({ level: s.level, base: s.base, top: s.top, parts: multi(s.polygons) })) : [];

  const heights = design.heights;
  const facts: Fact[] = [
    { label: 'Tool', value: TOOL_NAME },
    { label: 'Design', value: `${design.id}, ${design.name}` },
    { label: 'Floor area', value: `${fmtInt(design.floorArea)} sq m` },
    { label: 'Floors', value: String(design.floorsCount) },
    { label: 'Height', value: `${fmt1(heights.roofDeck.value)} m to the roof deck, ${fmt1(heights.withRoof.value)} m with the roof allowance` },
    { label: 'Floor area ratio', value: fmt2(design.far) },
    { label: 'Plot area', value: `${fmt1(plotFacts.area)} sq m` },
    { label: 'Date', value: meta.preparedOn ?? 'not given' },
  ];
  if (meta.link) facts.push({ label: 'Link', value: meta.link });
  facts.push(
    { label: 'Origin', value: `plot corner 1 at longitude ${first[0].toFixed(7)}, latitude ${first[1].toFixed(7)} (WGS84)` },
    { label: 'Axes', value: 'metres; x east, y north, z up' },
    { label: 'Status', value: STATUS_SENTENCE },
  );

  return {
    designId: design.id,
    designName: design.name,
    origin: [first[0], first[1]],
    plot,
    setback: track.allowed ? multi(track.footprint) : [],
    floors,
    planted: multi(design.plantedPolygons),
    fireLane: multi(design.fireLanePolygons),
    allowed,
    floorArea: design.floorArea,
    floorCount: design.floorsCount,
    heightRoofDeck: heights.roofDeck.value,
    heightWithRoof: heights.withRoof.value,
    far: design.far,
    plotArea: plotFacts.area,
    facts,
  };
}

/** A number with at most `d` decimals, no trailing zeros, never "-0". */
export function num(x: number, d = COORD_DECIMALS): string {
  let s = x.toFixed(d);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

export function exportFilename(designId: string, ext: string): string {
  const safe = designId.replace(/[^A-Za-z0-9-]+/g, '-');
  return `plot-feasibility-design-${safe}.${ext}`;
}

// What the overlay layer draws for a result: edge lines, the height slope as an inclined plane, and the
// labels pinned on the map. Pure: every figure written on the map is an engine figure, formatted; the
// arithmetic here only places things (midpoints, offsets, the plane through the engine's limit).

import type { Attribution, Design, EngineResult, TrackResult } from '../engine';
import type { LngLat } from '../types';
import { bboxCentre, makeProjection, signedArea, type XY } from '../data/geo';
import { fmt1, fmt2, fmtInt } from '../engine/round';
import { plainText, type MapFamily } from '../ui/view/model';
import { insetMulti, outlineAt, stackEdges, type P3, type Segment } from './geometry';
import type { SceneLabel } from './overlay3d';
import { COMPARE_INSET, levelSpan, PLATE_INSET } from './resultSolids';

const areaText = (n: number): string => `${fmtInt(n)} sq m`;

/** Corners turning less than this, degrees, get no upright line (points along a nearly straight edge). */
export const CORNER_TURN = 12;

/**
 * The crisp outline of the allowed space: the outline of every level where the shape changes, the
 * uprights at its corners, so the stepped or sloped face toward the road reads as steps.
 */
export function envelopeEdges(track: TrackResult | null): Segment[] {
  if (!track || !track.allowed) return [];
  return stackEdges(track.slices, CORNER_TURN);
}

/** A line round the ceiling of every storey, so storeys can be counted from any side. */
export function plateEdges(design: Design | null, inset = PLATE_INSET): Segment[] {
  if (!design || !design.available) return [];
  return design.floors.flatMap((f) => outlineAt(insetMulti(f.polygons, inset), f.top));
}

/** A design's silhouette: the outline of its stack of plates, uprights at its corners. */
export function designOutline(design: Design | null, inset = PLATE_INSET): Segment[] {
  if (!design || !design.available) return [];
  return stackEdges(
    design.floors.map((f) => ({ polygons: insetMulti(f.polygons, inset), base: f.base, top: f.top })),
    CORNER_TURN,
  );
}

/** A design's letter, above the middle of its top floor (and its roof element). */
export function designTag(design: Design | null, tone: 'tag' | 'tag-compare'): SceneLabel | null {
  if (!design || !design.available || !design.floors.length) return null;
  const top = design.floors[design.floors.length - 1];
  const at = centreOf(top.polygons);
  const z = Math.max(top.top, design.heights?.withRoof.value ?? design.height.withRoof);
  return at ? { at: [at[0], at[1], z + 1.5], text: design.id, tone } : null;
}

/** Height at which plan outlines are drawn in the 2D view, just above the ground slabs, m. */
export const PLAN_LINE_Z = 0.45;

/**
 * For the 2D view: the outline of every distinct floor shape in a stack, all drawn at ground level, so the
 * plan shows where upper floors step in without leaning with the perspective.
 */
export function planOutlines(levels: readonly { polygons: readonly LngLat[][][] }[], inset = 0): Segment[] {
  const seen = new Set<string>();
  const out: Segment[] = [];
  for (const l of levels) {
    const key = JSON.stringify(l.polygons);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(...outlineAt(inset ? insetMulti(l.polygons, inset) : l.polygons, PLAN_LINE_Z));
  }
  return out;
}

/** The compared design's silhouette, drawn on its translucent plates. */
export function compareEdges(design: Design | null): Segment[] {
  return designOutline(design, COMPARE_INSET);
}

// ---------------------------------------------------------------- failures

export interface Failure {
  levels: Set<number>;
  label: SceneLabel | null;
}

function ranges(levels: number[]): string {
  const sorted = [...levels].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]} to ${sorted[j]}`);
    i = j + 1;
  }
  return `${sorted.length === 1 ? 'Floor' : 'Floors'} ${parts.join(', ')}`;
}

const centreOf = (multi: readonly LngLat[][][]): LngLat | null => {
  const pts = multi.flatMap((p) => p[0] ?? []);
  return pts.length ? bboxCentre(pts) : null;
};

/**
 * The floors of a pushed design that break a rule, and one label naming the broken rules. A floor breaks
 * the cap when the running total passes it, and breaks the allowed space (slope or setbacks) when it is
 * above the last slice or larger than the slice at its level. Open space and planting fail at the ground.
 */
export function failures(design: Design | null, track: TrackResult | null): Failure {
  const none: Failure = { levels: new Set(), label: null };
  if (!design || !design.available || !design.pushed || !track) return none;
  const failed = design.checklist.filter((c) => c.pass === false);
  if (!failed.length) return none;
  const levels = new Set<number>();
  for (const f of design.floors) {
    if (f.runningTotal > track.cap && design.floorArea > track.cap) levels.add(f.level);
    const slice = track.slices.find((s) => s.level === f.level);
    if (!slice || f.area > slice.area + 1) levels.add(f.level);
  }
  const ground = failed.some((c) => /open|plant|green|coverage/i.test(`${c.ruleId} ${c.label}`));
  if (ground && design.floors.length) levels.add(design.floors[0].level);
  const names = [...new Set(failed.map((c) => plainText(c.label).toLowerCase()))];
  const top = design.floors[design.floors.length - 1];
  const at = centreOf(top?.polygons ?? []);
  const text = `${levels.size ? `${ranges([...levels])}: ` : ''}fails ${names.join(', ')}`;
  return { levels, label: at && top ? { at: [at[0], at[1], top.top + 2], text: text.charAt(0).toUpperCase() + text.slice(1), tone: 'fail' } : null };
}

// ---------------------------------------------------------------- the rule families

interface Local {
  proj: ReturnType<typeof makeProjection>;
  ring: XY[];
  ccw: boolean;
}

function local(plot: readonly LngLat[]): Local {
  const proj = makeProjection(bboxCentre([...plot]));
  const ring = plot.map(proj.toXY);
  return { proj, ring, ccw: signedArea(ring) > 0 };
}

/** Unit vectors of edge i: along it, and its normal pointing into the plot. */
function edgeFrame(l: Local, i: number): { a: XY; b: XY; along: XY; inward: XY; length: number } {
  const a = l.ring[i];
  const b = l.ring[(i + 1) % l.ring.length];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const along: XY = [dx / length, dy / length];
  const inward: XY = l.ccw ? [-along[1], along[0]] : [along[1], -along[0]];
  return { a, b, along, inward, length };
}

/** A label on every setback strip with its distance. */
export function setbackLabels(result: EngineResult, track: TrackResult | null): SceneLabel[] {
  if (!track || !track.allowed || result.input.plot.length < 3) return [];
  const l = local(result.input.plot);
  return track.setbacks
    .filter((s) => s.distance > 0 && s.edgeIndex < l.ring.length)
    .map((s) => {
      const e = edgeFrame(l, s.edgeIndex);
      const mid: XY = [(e.a[0] + e.b[0]) / 2 + (e.inward[0] * s.distance) / 2, (e.a[1] + e.b[1]) / 2 + (e.inward[1] * s.distance) / 2];
      const [lng, lat] = l.proj.toLngLat(mid);
      return { at: [lng, lat, 0.6] as P3, text: `${fmt2(s.distance)} m`, tone: 'setback' as const, place: 'centre' as const };
    });
}

/** The open ground's label: what the design keeps and what is required. */
export function openLabels(design: Design | null): SceneLabel[] {
  if (!design || !design.available) return [];
  const polys = (design as Partial<Design>).openPolygons ?? [];
  const largest = [...polys].sort((p, q) => (q[0]?.length ?? 0) - (p[0]?.length ?? 0))[0];
  const at = largest ? centreOf([largest]) : centreOf(design.floors[0]?.polygons ?? []);
  if (!at) return [];
  const o = (design as Partial<Design>).openSpace;
  const required = o?.required ?? design.openRequired;
  const provided = o?.provided ?? design.openProvided;
  return [{ at: [at[0], at[1], 0.8], text: `Open ground ${areaText(provided)}, ${areaText(required)} required`, tone: 'open' }];
}

/**
 * The cap level and what lies above it. The cap label also gives how much floor the allowed space could
 * hold (the sum of the engine's slice areas), so the share the cap leaves unused can be read off.
 */
export function areaLabels(track: TrackResult | null, attr: Attribution | null, design: Design | null, floorHeight: number): SceneLabel[] {
  if (!track || !track.allowed) return [];
  const out: SceneLabel[] = [];
  const cap = track.capLevel;
  const slice = cap ? track.slices.find((s) => s.level === cap.level) : undefined;
  const at = slice ? centreOf(slice.polygons) : centreOf(design?.floors[0]?.polygons ?? []);
  const holds = track.slices.reduce((s, x) => s + x.area, 0);
  const room = `the allowed space holds ${areaText(holds)}`;
  if (cap && at) out.push({ at: [at[0], at[1], cap.height + 1], text: `Floor area cap ${areaText(track.cap)}, reached at floor ${fmtInt(cap.level)}; ${room}`, tone: 'area' });
  if (!cap && at && design) out.push({ at: [at[0], at[1], design.height.roofDeck + 2], text: `Floor area cap ${areaText(track.cap)} not reached; ${room}`, tone: 'area' });
  const lost = (attr?.area ?? []).filter((r) => r.polygons.length);
  if (lost.length && at) {
    const top = Math.max(...lost.map((r) => levelSpan(r, track, floorHeight).top));
    out.push({ at: [at[0], at[1], top + 2], text: `${lost.length === 1 ? '1 floor' : `${fmtInt(lost.length)} floors`} of it over the cap, unused`, tone: 'area' });
  }
  return out;
}

export interface SlopePlane {
  triangles: [P3, P3, P3][];
  edges: Segment[];
  label: SceneLabel;
}

/**
 * The height slope as an inclined plane rising at 2 to 1 from the far side of the governing road, placed
 * from the engine's own figures: it passes the engine's allowed height exactly at the setback line.
 */
export function slopePlane(result: EngineResult, design: Design | null): SlopePlane | null {
  if (!design || !result.plot || !result.tracks) return null;
  const track = result.tracks[design.track];
  const frontages = result.plot.frontages;
  if (!frontages.length || !track.allowed) return null;
  const frontage = frontages.find((f) => f.roadKey === track.governingRoadKey) ?? [...frontages].sort((a, b) => b.length - a.length)[0];
  const edgeIndex = [...frontage.edgeIndices].sort((a, b) => (result.plot?.edges[b]?.length ?? 0) - (result.plot?.edges[a]?.length ?? 0))[0];
  const h = track.heightAtSetbackLine.find((x) => x.roadKey === frontage.roadKey) ?? track.heightAtSetbackLine[0];
  const setback = track.setbacks.find((s) => s.edgeIndex === edgeIndex)?.distance;
  if (edgeIndex === undefined || !h || setback === undefined) return null;
  const l = local(result.input.plot);
  const e = edgeFrame(l, edgeIndex);
  // Distance of the far side outward from the plot edge, so that 2 x (far + setback) = h.
  const far = h.height / 2 - setback;
  const depth = Math.max(...l.ring.map((p) => (p[0] - e.a[0]) * e.inward[0] + (p[1] - e.a[1]) * e.inward[1]));
  const zTop = Math.max(h.height, design.height.withRoof, ...track.slices.map((s) => s.top)) + 8;
  const tTop = Math.min(zTop / 2, far + depth + 10);
  const s0 = -12;
  const s1 = e.length + 12;
  const at = (s: number, t: number): P3 => {
    // t: metres from the far side towards the plot; height 2t.
    const x = e.a[0] + e.along[0] * s + e.inward[0] * (t - far);
    const y = e.a[1] + e.along[1] * s + e.inward[1] * (t - far);
    const [lng, lat] = l.proj.toLngLat([x, y]);
    return [lng, lat, 2 * t];
  };
  const p00 = at(s0, 0);
  const p10 = at(s1, 0);
  const p01 = at(s0, tTop);
  const p11 = at(s1, tTop);
  const tSet = far + setback;
  const lim0 = at(s0, tSet);
  const lim1 = at(s1, tSet);
  const mid = at(e.length / 2, tSet);
  return {
    triangles: [
      [p00, p10, p11],
      [p00, p11, p01],
    ],
    edges: [
      { a: p00, b: p10 },
      { a: p10, b: p11 },
      { a: p11, b: p01 },
      { a: p01, b: p00 },
      { a: lim0, b: lim1 },
    ],
    label: { at: [mid[0], mid[1], mid[2] + 1.5], text: `Height limit ${fmt1(h.height)} m at the setback line`, tone: 'height' },
  };
}

/**
 * Labels on the plot's roads with the width in use, marked when it was typed. `nearest` holds, by road
 * key, the gap in metres for a road the auto rule took as the nearest one; its label says so.
 */
export function roadLabels(result: EngineResult, nearest: ReadonlyMap<string, number> = new Map()): SceneLabel[] {
  if (!result.plot || result.input.plot.length < 3) return [];
  const l = local(result.input.plot);
  return result.plot.frontages.map((f) => {
    const i = [...f.edgeIndices].sort((a, b) => (result.plot?.edges[b]?.length ?? 0) - (result.plot?.edges[a]?.length ?? 0))[0];
    const e = edgeFrame(l, i);
    const out = f.width / 2 + 1;
    const [lng, lat] = l.proj.toLngLat([(e.a[0] + e.b[0]) / 2 - e.inward[0] * out, (e.a[1] + e.b[1]) / 2 - e.inward[1] * out]);
    const typed = result.input.edges[i]?.widthSource === 'user';
    const gap = nearest.get(f.roadKey);
    const near = gap === undefined ? '' : `. Nearest road, ${gap < 0.5 ? 'under 1' : Math.round(gap)} m away`;
    return { at: [lng, lat, 0] as P3, text: `${f.roadName ? `${f.roadName}, ` : ''}${fmt1(f.width)} m${typed ? ', typed' : ''}${near}`, tone: 'road' as const, place: 'centre' as const };
  });
}

/** Labels for the selected family, from the engine result. */
export function familyLabels(family: MapFamily | null, result: EngineResult, design: Design | null, track: TrackResult | null, attr: Attribution | null): SceneLabel[] {
  switch (family) {
    case 'setback':
      return setbackLabels(result, track);
    case 'open':
      return openLabels(design);
    case 'area':
      return areaLabels(track, attr, design, result.input.floorHeight);
    default:
      return [];
  }
}

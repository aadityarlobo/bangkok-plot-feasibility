// Notes the engine cannot make because it never sees roads or buildings (SPEC 7, 15.J): the plot covers
// existing buildings, overlaps a road surface, or lies near Sukhumvit Road. Notes, not errors.

import pc from 'polygon-clipping';
import type { LngLat, RoadFeature } from '../types';
import { fmtInt } from '../engine/round';
import { bboxCentre, makeProjection, pointInRing, pointSegmentDistance, segmentsCross, type XY } from '../data/geo';

/** Sukhumvit Road's name in the road register (the main road, not a soi). */
export const SUKHUMVIT_NAME = 'ถนนสุขุมวิท';
/** SPEC 15.J: within this distance of Sukhumvit Road the frontage needs the official map. */
export const SUKHUMVIT_NOTE_DISTANCE_M = 50;

export interface SiteNote {
  code: 'buildings' | 'crossing-cleared' | 'crossing' | 'road-surface' | 'sukhumvit';
  message: string;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boxOf(points: readonly XY[]): Box {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    b.minX = Math.min(b.minX, x);
    b.minY = Math.min(b.minY, y);
    b.maxX = Math.max(b.maxX, x);
    b.maxY = Math.max(b.maxY, y);
  }
  return b;
}

const boxesMeet = (a: Box, b: Box, pad = 0): boolean => a.minX - pad <= b.maxX && b.minX - pad <= a.maxX && a.minY - pad <= b.maxY && b.minY - pad <= a.maxY;

const open = (ring: readonly XY[]): XY[] => {
  const n = ring.length;
  return n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? ring.slice(0, -1) : [...ring];
};

/** True when two simple rings share any area (a vertex inside the other, or crossing edges). */
export function ringsOverlap(a: readonly XY[], b: readonly XY[]): boolean {
  const p = open(a);
  const q = open(b);
  if (p.length < 3 || q.length < 3 || !boxesMeet(boxOf(p), boxOf(q))) return false;
  if (p.some((v) => pointInRing(v, q)) || q.some((v) => pointInRing(v, p))) return true;
  for (let i = 0; i < p.length; i++) {
    const a1 = p[i];
    const a2 = p[(i + 1) % p.length];
    for (let j = 0; j < q.length; j++) if (segmentsCross(a1, a2, q[j], q[(j + 1) % q.length])) return true;
  }
  return false;
}

/** Shortest distance in metres between a ring and a polyline (0 when the line enters the ring). */
export function ringLineDistance(ring: readonly XY[], line: readonly XY[]): number {
  const p = open(ring);
  let best = Infinity;
  for (const v of line) {
    if (pointInRing(v, p)) return 0;
  }
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    for (let j = 0; j + 1 < line.length; j++) {
      const c = line[j];
      const d = line[j + 1];
      if (segmentsCross(a, b, c, d)) return 0;
      best = Math.min(best, pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
    }
  }
  return best;
}

/** A plot edge within this distance of a legal road line, at both ends and the middle, lies on it (DECISIONS 67), m. */
export const LEGAL_LINE_TOLERANCE_M = 0.5;

/** Distance from a point to the nearest segment of some lines, m. */
function lineDistance(p: XY, lines: readonly (readonly XY[])[]): number {
  let best = Infinity;
  for (const line of lines) for (let j = 0; j + 1 < line.length; j++) best = Math.min(best, pointSegmentDistance(p, line[j], line[j + 1]));
  return best;
}

/** The plot edges (index i: corner i to corner i + 1) that lie on a legal road line: the centreline offset by half the legal width. */
export function edgesOnLegalLine(ring: readonly XY[], roads: readonly RoadFeature[], toXY: (p: LngLat) => XY): number[] {
  const p = open(ring);
  const box = boxOf(p);
  const legal = roads
    .filter((r) => r.width !== null && r.width > 0)
    .map((r) => ({ half: r.width! / 2, lines: r.lines.map((l) => l.map(toXY)) }))
    .filter((r) => r.lines.some((l) => boxesMeet(box, boxOf(l), r.half + LEGAL_LINE_TOLERANCE_M)));
  const out: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (legal.some((r) => [a, m, b].every((q) => Math.abs(lineDistance(q, r.lines) - r.half) <= LEGAL_LINE_TOLERANCE_M))) out.push(i);
  }
  return out;
}

/**
 * True when the plot overlaps a road surface anywhere other than across an edge on a legal road line: a piece of
 * the overlap that touches such an edge is the base map's surface reaching past the legal line, not a fault of the plot.
 */
function overlapsRoadOffLegal(ring: readonly XY[], road: readonly XY[], legalEdges: readonly number[]): boolean {
  if (!ringsOverlap(ring, road)) return false;
  if (!legalEdges.length) return true;
  const p = open(ring);
  const close = (r: readonly XY[]): [number, number][] => [...open(r), open(r)[0]].map((v) => [v[0], v[1]]);
  let pieces: [number, number][][][];
  try {
    pieces = pc.intersection([close(p)], [close(road)]);
  } catch {
    return true;
  }
  const edges = legalEdges.map((i) => [p[i], p[(i + 1) % p.length]] as const);
  return pieces.some((piece) => !piece[0].some((v) => edges.some(([a, b]) => pointSegmentDistance(v as XY, a, b) <= LEGAL_LINE_TOLERANCE_M)));
}

export interface SiteNoteInput {
  plot: readonly LngLat[];
  /** Existing buildings on the plot (already ghosted on the map). */
  buildingCount: number;
  /** Kept buildings that cross the plot outline, with the area inside it, sq m (scene/ghosts.ts). */
  crossing?: readonly { overlap: number }[];
  /** Buildings crossing the outline that are treated as on the plot and cleared (scene/ghosts.ts plotBuildings). */
  crossingCleared?: number;
  /** Road surface polygons, outer ring first. */
  roadAreas: readonly (readonly LngLat[][])[];
  roads: readonly RoadFeature[];
}

export function siteNotes({ plot, buildingCount, crossing = [], crossingCleared = 0, roadAreas, roads }: SiteNoteInput): SiteNote[] {
  if (plot.length < 3) return [];
  const proj = makeProjection(bboxCentre(plot));
  const ring = plot.map(proj.toXY);
  const box = boxOf(ring);
  const notes: SiteNote[] = [];
  if (buildingCount > 0) {
    notes.push({
      code: 'buildings',
      message: `Assumes the ${buildingCount === 1 ? 'existing building is' : `${buildingCount} existing buildings are`} cleared.`,
    });
  }
  if (crossingCleared) {
    notes.push({
      code: 'crossing-cleared',
      message:
        crossingCleared === 1
          ? '1 building crosses the plot outline and is counted as on the plot, so cleared. Check the outline.'
          : `${crossingCleared} buildings cross the plot outline and are counted as on the plot, so cleared. Check the outline.`,
    });
  }
  if (crossing.length) {
    const n = crossing.length;
    const largest = fmtInt(Math.max(...crossing.map((c) => c.overlap)));
    notes.push({
      code: 'crossing',
      message:
        n === 1
          ? `1 neighbouring building crosses the plot outline and is kept. Check the outline. ${largest} sq m of it is inside the plot.`
          : `${n} neighbouring buildings cross the plot outline and are kept. Check the outline. The largest overlap is ${largest} sq m.`,
    });
  }
  const legalEdges = edgesOnLegalLine(ring, roads, proj.toXY);
  const onRoad = roadAreas.some((poly) => {
    const outer = poly[0];
    if (!outer || outer.length < 3) return false;
    const xy = outer.map(proj.toXY);
    return boxesMeet(box, boxOf(xy)) && overlapsRoadOffLegal(ring, xy, legalEdges);
  });
  if (onRoad) notes.push({ code: 'road-surface', message: 'The plot overlaps a road surface on the city base map. Check the boundary against the title deed.' });
  const near = roads.some(
    (r) =>
      r.name === SUKHUMVIT_NAME &&
      r.lines.some((line) => {
        const xy = line.map(proj.toXY);
        return boxesMeet(box, boxOf(xy), SUKHUMVIT_NOTE_DISTANCE_M) && ringLineDistance(ring, xy) <= SUKHUMVIT_NOTE_DISTANCE_M;
      }),
  );
  if (near) notes.push({ code: 'sukhumvit', message: `The plot is within ${SUKHUMVIT_NOTE_DISTANCE_M} m of Sukhumvit Road: check the official map for the Sukhumvit frontage.` });
  return notes;
}

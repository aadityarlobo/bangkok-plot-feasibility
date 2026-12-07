// Height slope (SPEC 15.D): limit at a point = factor x distance to the far boundary of its governing road.
//
// Judgment call (MR 55 clauses 44 to 46, DECISIONS.md 8): "the nearest road" is read per point. The wider
// road governs the whole plot on a corner of two unequal roads when the building is no longer than 60 m
// along the narrower road (clause 46), and for two parallel unequal roads no more than 60 m apart when the
// building is no wider than 60 m along the wider road (clause 45). The building's extent is taken from the
// footprint for the envelope and from the plate for a design. Equal widths or other layouts: nearest road.
// The per-point nearest road is approximated by a Voronoi split of points sampled every
// MODEL.nearestRoadSampleSpacing along each road's edges (bisector error under 0.1 m at 6 m from the road).

import { MODEL, RULES } from '../rules';
import { polylineBufferParts } from './buffer';
import { difference, intersect, union } from './clipper';
import { add, bboxOf, clipRingHalfPlane, dot, extentAlong, mpolySegs, mul, pointInPoly, pointSegDist, polyArea, polySegs, ringSignedArea, segSetDist, sub } from './geom';
import type { MPoly, Poly, Pt, Ring, Seg } from './geom';
import { SLOPE_FACTOR, roadsMeetAtCorner } from './plotctx';
import type { PlotCtx, Road } from './plotctx';
import type { HeightMode } from './types';

const TWO_ROADS = RULES['B-HEIGHT-2'].params;

export interface HeightModel {
  mode: HeightMode;
  /** The plot's bounding box: buffer parts farther than r from it are skipped, the same parts for every caller. */
  box: { minX: number; minY: number; maxX: number; maxY: number };
  /** Roads with their governing region (null region = whole plot). */
  parts: { road: Road; cell: MPoly | null }[];
  /** For the clause-46 row: the narrower road on a corner and the building length along it. */
  corner: { narrow: Road; length: number } | null;
  /** For the clause-45 row: the wider road of a parallel pair and the building width along it. */
  parallel: { wide: Road; length: number } | null;
  detail: string;
}

const fbCache = new WeakMap<Road, Seg[]>();
function fbSegs(road: Road): Seg[] {
  let segs = fbCache.get(road);
  if (!segs) {
    segs = road.farBoundaries.flatMap((pl) => pl.slice(0, -1).map((a, i) => ({ a, b: pl[i + 1] })));
    fbCache.set(road, segs);
  }
  return segs;
}

function voronoiCells(ctx: PlotCtx, roads: Road[]): MPoly[] {
  const box = bboxOf(ctx.ring);
  const pad = MODEL.roadExtension;
  const frame: Ring = [
    [box.minX - pad, box.minY - pad],
    [box.maxX + pad, box.minY - pad],
    [box.maxX + pad, box.maxY + pad],
    [box.minX - pad, box.maxY + pad],
  ];
  const samples = roads.map((r) =>
    r.edges.flatMap((i) => {
      const e = ctx.edges[i];
      const k = Math.max(1, Math.ceil(e.length / MODEL.nearestRoadSampleSpacing));
      return Array.from({ length: k + 1 }, (_, j) => add(e.a, mul(sub(e.b, e.a), j / k)));
    }),
  );
  return roads.map((_, j) => {
    const others = samples.filter((__, k) => k !== j).flat();
    const cells: MPoly = [];
    for (const s of samples[j]) {
      let cell = frame;
      for (const q of others) {
        const nrm = sub(q, s);
        cell = clipRingHalfPlane(cell, nrm, (dot(q, q) - dot(s, s)) / 2);
        if (cell.length < 3) break;
      }
      if (cell.length >= 3 && ringSignedArea(cell) > 1e-9) cells.push([cell]);
    }
    return union(cells);
  });
}

/** Decide how the slope is measured, given the building's (or footprint's) points. */
export function heightModel(ctx: PlotCtx, pts: Pt[]): HeightModel {
  const roads = ctx.roads.slice().sort((p, q) => q.width - p.width || (p.key < q.key ? -1 : 1));
  const box = bboxOf(ctx.ring);
  if (roads.length === 1) return { mode: 'single', box, parts: [{ road: roads[0], cell: null }], corner: null, parallel: null, detail: 'One road: the slope is measured from its far side.' };
  const wide = roads[0];
  let corner: HeightModel['corner'] = null;
  let parallel: HeightModel['parallel'] = null;
  const cosTol = Math.cos((MODEL.parallelToleranceDeg * Math.PI) / 180);
  const allWider = roads.slice(1).every((r) => {
    if (r.width === wide.width) return false;
    if (roadsMeetAtCorner(ctx, wide, r)) {
      const length = extentAlong(pts, r.along);
      corner = { narrow: r, length };
      return length <= TWO_ROADS.maxBuildingLength;
    }
    if (Math.abs(dot(r.along, wide.along)) >= cosTol) {
      const mid = ctx.edges[r.edges[Math.floor(r.edges.length / 2)]].a;
      const spacing = Math.abs(dot(sub(mid, wide.anchor), wide.inward));
      const length = extentAlong(pts, wide.along);
      parallel = { wide, length };
      return spacing <= TWO_ROADS.maxRoadSpacing && length <= TWO_ROADS.maxBuildingLength;
    }
    return false;
  });
  if (allWider) {
    return { mode: 'wider', box, parts: [{ road: wide, cell: null }], corner, parallel, detail: `The wider road (${wide.width} m) governs the whole plot (MR 55 clauses 45 and 46).` };
  }
  const cells = voronoiCells(ctx, roads);
  return {
    mode: 'nearest',
    box,
    parts: roads.map((road, k) => ({ road, cell: cells[k] })),
    corner,
    parallel,
    detail: 'Each point follows its nearest road (MR 55 clause 44); the two-road overrides do not apply here.',
  };
}

const radiusOf = (t: number): number => t / SLOPE_FACTOR;

/** Region of m above the slope at height t (before clipping to m). */
function removal(hm: HeightModel, t: number): MPoly {
  const r = radiusOf(t);
  const box = hm.box;
  if (hm.mode !== 'nearest') return hm.parts.flatMap((p) => p.road.farBoundaries.flatMap((pl) => polylineBufferParts(pl, r, box)));
  const regions: MPoly = [];
  for (const p of hm.parts) {
    const parts = p.road.farBoundaries.flatMap((pl) => polylineBufferParts(pl, r, box));
    if (!parts.length || !p.cell) continue;
    regions.push(...intersect(p.cell, union(parts)));
  }
  return regions;
}

/** Shortest distance from m to any far boundary in the model. */
export function fbDistance(segs: Seg[], hm: HeightModel): number {
  return Math.min(...hm.parts.map((p) => segSetDist(segs, fbSegs(p.road))));
}

/**
 * Shortest distance from a plate to the far boundary of the road that governs each of its points: the plate's
 * lowest allowed height is SLOPE_FACTOR times this. With one governing road it equals fbDistance; where each
 * point follows its nearest road, each part of the plate is measured to its own road only (the far side of a
 * narrow road does not limit the part of the plate that the wide road governs).
 */
export function governingDistance(plate: Poly, hm: HeightModel): number {
  if (hm.mode !== 'nearest') return fbDistance(polySegs(plate), hm);
  let best = Infinity;
  for (const p of hm.parts) {
    if (!p.cell) continue;
    // A plate cut along the line between two roads' regions leaves slivers of no area in the other region;
    // they are ignored, as the slope check ignores less than its area tolerance above the slope.
    const piece = intersect([plate], p.cell).filter((q) => polyArea(q) >= MODEL.slopeAreaTolerance);
    if (piece.length) best = Math.min(best, segSetDist(mpolySegs(piece), fbSegs(p.road)));
  }
  return Number.isFinite(best) ? best : fbDistance(polySegs(plate), hm);
}

/** Distance from a plate (or set of pieces) to the model's far boundaries, measured once per object and model. */
const distCache = new WeakMap<HeightModel, WeakMap<object, number>>();
function cachedDistance(key: MPoly | Poly, hm: HeightModel, segs: () => Seg[]): number {
  let byKey = distCache.get(hm);
  if (!byKey) {
    byKey = new WeakMap();
    distCache.set(hm, byKey);
  }
  let d = byKey.get(key);
  if (d === undefined) {
    d = fbDistance(segs(), hm);
    byKey.set(key, d);
  }
  return d;
}

/** m without the part above the slope at height t; returns m itself when the slope does not reach it. */
export function slopeCut(m: MPoly, hm: HeightModel, t: number): MPoly {
  if (!m.length) return m;
  if (cachedDistance(m, hm, () => mpolySegs(m)) >= radiusOf(t)) return m;
  return difference(m, removal(hm, t));
}

/** How far a plate breaks the slope at height t: area above it and height excess (m). */
export function slopeExcess(plate: Poly, hm: HeightModel, t: number): { area: number; height: number } {
  const segs = (): Seg[] => polySegs(plate);
  if (hm.mode !== 'nearest') {
    const d = cachedDistance(plate, hm, segs);
    const height = t - SLOPE_FACTOR * d;
    if (height <= MODEL.geometryTolerance) return { area: 0, height: Math.max(0, height) };
    const over = intersect([plate], union(removal(hm, t)));
    return { area: over.reduce((s, p) => s + p.reduce((a, r) => a + ringSignedArea(r), 0), 0), height };
  }
  if (cachedDistance(plate, hm, segs) >= radiusOf(t)) return { area: 0, height: 0 };
  const kept = difference([plate], removal(hm, t));
  const total = plate.reduce((a, r) => a + ringSignedArea(r), 0);
  const left = kept.reduce((s, p) => s + p.reduce((a, r) => a + ringSignedArea(r), 0), 0);
  const area = Math.max(0, total - left);
  // The per-point nearest road is a sampled split; only the area above the slope is a fair measure here.
  // Height excess: worst plate vertex against the far boundary of its own road (cell), for the message.
  let height = 0;
  for (const ring of plate) {
    for (const v of ring) {
      const own = hm.parts.find((p) => p.cell && p.cell.some((poly) => pointInPoly(v, poly)));
      if (!own) continue;
      const d = Math.min(...fbSegs(own.road).map((s) => pointSegDist(v, s.a, s.b)));
      height = Math.max(height, t - SLOPE_FACTOR * d);
    }
  }
  return { area, height: area >= MODEL.slopeAreaTolerance ? Math.max(0, height) : 0 };
}

/** Allowed height at a road's setback line (straight road): factor x (setback + width). */
export function heightAtSetback(road: Road, setback: number): number {
  return SLOPE_FACTOR * (setback + road.width);
}

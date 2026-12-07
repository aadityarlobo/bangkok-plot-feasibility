// Measures of a building that the rules test: class, open space, planted ground, fire lane, facade.

import { MODEL, RULES } from '../rules';
import { roundGrowParts, sectorArea } from './buffer';
import { difference, intersect, union } from './clipper';
import { convexHull, cross, dist, dot, isConvexPoly, mul, pointSegDist, polyArea, ringPerimeter, rightNormal, sub, unit } from './geom';
import type { MPoly, Poly } from './geom';
import type { Env } from './env';
import { setbackSegments } from './setbacks';
import { h1 } from './round';

const HR = RULES['B-HR'].params;
const XL = RULES['B-XL'].params;
const LANE = RULES['B-FIRE'].params;
const FACADE = RULES['B-FACADE'].params;

export function classify(roofDeck: number, gfaDisp: number, maxFloorDisp: number): { highRise: boolean; extraLarge: boolean } {
  return { highRise: h1(roofDeck) >= HR.heightThreshold, extraLarge: gfaDisp >= XL.areaThreshold || maxFloorDisp >= XL.areaThreshold };
}

/** Required open space: the largest of the zone ratio, the plot shares and the largest-floor share (SPEC 15.F.1). */
export function requiredOpen(env: Env, gfa: number, fmax: number, hrOrXl: boolean): { value: number; parts: { ruleId: string; value: number }[] } {
  const p = env.type.params;
  const parts = [
    { ruleId: 'Z-OSR', value: env.zone.osr * gfa },
    { ruleId: 'B-OPEN-BKK', value: p.openPlotShareBangkok * env.plotArea },
    ...(hrOrXl ? [{ ruleId: 'B-OPEN-HR', value: p.openPlotShareHighRise * env.plotArea }] : []),
    { ruleId: 'B-OPEN-55', value: p.openLargestFloorShare * fmax },
  ];
  return { value: Math.max(...parts.map((q) => q.value)), parts };
}

/** Which of the open-space rules a part is, with the plain label used everywhere on screen. */
export function openBasis(env: Env, ruleId: string): { basis: 'perFloorArea' | 'plotShare' | 'largestFloorShare'; label: string } {
  const p = env.type.params;
  if (ruleId === 'Z-OSR') return { basis: 'perFloorArea', label: `${fmtPctPlain(env.zone.osr)} of the floor area` };
  if (ruleId === 'B-OPEN-55') return { basis: 'largestFloorShare', label: `${fmtPctPlain(p.openLargestFloorShare)} of the largest floor` };
  return { basis: 'plotShare', label: `${fmtPctPlain(ruleId === 'B-OPEN-HR' ? p.openPlotShareHighRise : p.openPlotShareBangkok)} of the plot area` };
}

const fmtPctPlain = (share: number): string => `${Math.round(share * 10000) / 100}%`;

/** Fire lane width needed from each edge: the lane, from the planned road line, clear of the waterside strip. */
export function laneClearance(env: Env): number[] {
  const l3 = RULES['Z-L3'].params;
  return env.ctx.edges.map((e) => {
    const widen = env.ctx.roads.find((r) => r.key === e.roadKey)?.widen ?? 0;
    if (e.kind === 'waterway' && !env.input.fireLanePlanted) return LANE.width + ((e.width ?? 0) < l3.narrowWidth ? l3.narrowStrip : l3.wideStrip);
    return LANE.width + widen;
  });
}

/**
 * Area of G grown by the lane, for the trimming search. For a convex G the grow parts do not overlap, so the
 * area is exact: G plus one rectangle per edge plus one sector per corner. For a non-convex G the same sum
 * is taken over its convex hull, which can only overstate the lane (and so understate planted ground).
 */
export function laneHullArea(g: Poly): number {
  const ring = isConvexPoly(g) ? g[0] : convexHull(g[0]);
  const r = LANE.width;
  let s = polyArea([ring]) + r * ringPerimeter(ring);
  for (let i = 0, n = ring.length; i < n; i++) {
    const prev = ring[(i + n - 1) % n];
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (dist(prev, a) > 1e-9 && dist(a, b) > 1e-9 && cross(sub(a, prev), sub(b, a)) > 0) s += sectorArea(r, rightNormal(unit(sub(a, prev))), rightNormal(unit(sub(b, a))));
  }
  return s;
}

/** The fire lane band around the ground plate, clipped to the plot. */
export function laneBand(env: Env, g: Poly): MPoly {
  const grown = union([g], roundGrowParts(g, LANE.width));
  return difference(intersect(grown, [[env.ctx.ring]]), [g]);
}

export interface FacadeResult {
  pass: boolean;
  length: number;
  needed: number;
  distance: number;
  roadName: string | null;
}

/**
 * BKK clause 53 on the ground plate: road-facing line longer than perimeter / 8 and no more than 20 m from
 * the road. Judgment call: distances are measured to the road line, which continues past the plot's
 * frontage (the same extension as the setbacks), and from the planned line where the plan widens the road.
 */
export function facade(env: Env, g: Poly): FacadeResult {
  const ring = g[0];
  const perimeter = ringPerimeter(ring);
  const needed = perimeter / FACADE.perimeterDivisor;
  const cosTol = Math.cos((MODEL.facadeNormalToleranceDeg * Math.PI) / 180);
  let best: FacadeResult = { pass: false, length: 0, needed, distance: Infinity, roadName: null };
  const segs = setbackSegments(env.ctx);
  for (const road of env.ctx.roads) {
    const redges = road.edges.map((i) => ({ ...segs[i], nIn: env.ctx.edges[i].nIn }));
    let length = 0;
    let worst = 0;
    let nearest = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const l = dist(a, b);
      if (l < 1e-9) continue;
      const o = rightNormal(unit(sub(b, a)));
      const mid = mul([a[0] + b[0], a[1] + b[1]], 0.5);
      const near = redges.reduce((p, e) => (pointSegDist(mid, e.a, e.b) < pointSegDist(mid, p.a, p.b) ? e : p), redges[0]);
      if (dot(o, mul(near.nIn, -1)) < cosTol) continue;
      const d = Math.max(...[a, b].map((p) => Math.min(...redges.map((e) => pointSegDist(p, e.a, e.b))))) - road.widen;
      nearest = Math.min(nearest, d);
      if (d > FACADE.maxDistance + MODEL.checkTolerance) continue;
      length += l;
      worst = Math.max(worst, d);
    }
    // Strictly longer, with a centimetre to spare so the shown 2-decimal figures agree.
    const res: FacadeResult = { pass: length > needed + MODEL.checkTolerance * 10, length, needed, distance: length > 0 ? worst : nearest, roadName: road.name };
    if (res.length - res.needed > best.length - best.needed) best = res;
  }
  return best;
}

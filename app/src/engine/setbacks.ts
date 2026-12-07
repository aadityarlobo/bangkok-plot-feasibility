// Setback distances per edge and the buildable footprint (SPEC 4, 15.E, 16.2).

import { MODEL, RULES } from '../rules';
import { disk, sector, segRect } from './buffer';
import { difference } from './clip';
import { add, dot, leftNormal, mul } from './geom';
import type { MPoly, Pt, Ring } from './geom';
import type { PlotCtx } from './plotctx';

export interface EdgeRule {
  distance: number;
  ruleIds: string[];
}

const HR_SB = RULES['B-HR-SB'].params;
const LANE = RULES['B-FIRE'].params;
const SB_ROAD = RULES['B-SB-ROAD'].params;
const SIDE_BKK = RULES['B-SIDE-BKK'].params;
const SIDE_55 = RULES['B-SIDE-55'].params;
const AROUND = RULES['B-AROUND'].params;
const WATER = RULES['B-WATER'].params;
const L3 = RULES['Z-L3'].params;
const CORNER = RULES['B-CORNER'].params;

function widenOf(ctx: PlotCtx, edge: number): number {
  const key = ctx.edges[edge].roadKey;
  return ctx.roads.find((r) => r.key === key)?.widen ?? 0;
}

function waterStrip(width: number): number {
  return width < L3.narrowWidth ? L3.narrowStrip : L3.wideStrip;
}

/**
 * Tower track: 6 m from every edge (MR 33 clause 4), plus the planned-widening offset on road edges.
 * Judgment call: on a waterway edge the waterside planted strip (Z-L3) and the paved fire lane cannot
 * share ground, so when the lane does not count as planted the tower keeps the strip plus the lane.
 */
export function towerSetbacks(ctx: PlotCtx, fireLanePlanted: boolean): EdgeRule[] {
  return ctx.edges.map((e) => {
    if (e.kind === 'road') {
      const w = widenOf(ctx, e.i);
      return { distance: HR_SB.distance + w, ruleIds: w > 0 ? ['B-HR-SB', 'R-PLANNED'] : ['B-HR-SB'] };
    }
    if (e.kind === 'waterway' && !fireLanePlanted) {
      const strip = waterStrip(e.width ?? 0);
      return { distance: Math.max(HR_SB.distance, LANE.width + strip), ruleIds: ['B-HR-SB', 'B-FIRE', 'Z-L3'] };
    }
    return { distance: HR_SB.distance, ruleIds: ['B-HR-SB'] };
  });
}

/** Road setback by width (MR 55 clause 41, BKK clause 50), for a building of n storeys and height h. */
export function roadWidthSetback(width: number, n: number, h: number): number {
  const half = width / 2;
  const anyBuilding = width < SB_ROAD.veryNarrowRoadWidth ? SB_ROAD.veryNarrowCentreDistance - half : 0;
  let applied = 0;
  if (n > SB_ROAD.appliesAboveStoreys || h > SB_ROAD.appliesAboveHeight) {
    if (width < SB_ROAD.narrowRoadWidth) applied = SB_ROAD.narrowCentreDistance - half;
    else if (width <= SB_ROAD.wideRoadWidth) applied = SB_ROAD.midShare * width;
    else applied = SB_ROAD.wideDistance;
  }
  return Math.max(anyBuilding, applied, 0);
}

export const aroundSetback = (h: number): number => (h > AROUND.heightThreshold ? AROUND.highDistance : AROUND.lowDistance);

/** BKK clause 54 (3rd storey or above 9 m) and MR 55 clause 50 (building above 9 m): applied to the whole wall. */
export function neighbourSetback(n: number, h: number): number {
  const bkk = n >= SIDE_BKK.storeyThreshold || h > SIDE_BKK.heightThreshold ? SIDE_BKK.highDistance : SIDE_BKK.lowDistance;
  const mr55 = h > SIDE_55.heightThreshold ? SIDE_55.highDistance : SIDE_55.lowDistance;
  return Math.max(bkk, mr55, aroundSetback(h));
}

/** Low-rise track setbacks for a building of n storeys and height h (SPEC 15.E.2). */
export function lowriseSetbacks(ctx: PlotCtx, n: number, h: number): EdgeRule[] {
  return ctx.edges.map((e) => {
    if (e.kind === 'road') {
      const byWidth = roadWidthSetback(e.width ?? 0, n, h);
      const around = aroundSetback(h);
      const w = widenOf(ctx, e.i);
      const ids = byWidth >= around ? ['B-SB-ROAD'] : ['B-AROUND'];
      return { distance: Math.max(byWidth, around) + w, ruleIds: w > 0 ? [...ids, 'R-PLANNED'] : ids };
    }
    if (e.kind === 'waterway') {
      const width = e.width ?? 0;
      const water = width < WATER.narrowWidth ? WATER.narrowDistance : WATER.wideDistance;
      return { distance: Math.max(water, waterStrip(width), aroundSetback(h)), ruleIds: ['B-WATER', 'Z-L3'] };
    }
    return { distance: neighbourSetback(n, h), ruleIds: ['B-SIDE-BKK', 'B-SIDE-55'] };
  });
}

type SetbackSeg = { a: Pt; b: Pt; extStart: boolean; extEnd: boolean };
const segCache = new WeakMap<PlotCtx, readonly SetbackSeg[]>();

/** Segment of each edge used for the setback, extended where its road or waterway run continues past a convex corner (worked out once per plot). */
export function setbackSegments(ctx: PlotCtx): readonly SetbackSeg[] {
  let segs = segCache.get(ctx);
  if (!segs) {
    segs = computeSegments(ctx);
    segCache.set(ctx, segs);
  }
  return segs;
}

function computeSegments(ctx: PlotCtx): SetbackSeg[] {
  const ext = new Map<number, { s: boolean; e: boolean }>();
  for (const run of [...ctx.roads.flatMap((r) => r.runs), ...ctx.waterRuns]) {
    const first = run.edges[0];
    const last = run.edges[run.edges.length - 1];
    ext.set(first, { s: run.extendStart, e: ext.get(first)?.e ?? false });
    ext.set(last, { s: ext.get(last)?.s ?? false, e: run.extendEnd });
  }
  const reach = MODEL.roadExtension;
  return ctx.edges.map((e) => {
    const x = ext.get(e.i) ?? { s: false, e: false };
    return {
      a: x.s ? add(e.a, mul(e.dir, -reach)) : e.a,
      b: x.e ? add(e.b, mul(e.dir, reach)) : e.b,
      extStart: x.s,
      extEnd: x.e,
    };
  });
}

/** Corner splays (BKK clause 51) for the low-rise track: triangles with 4 m legs. */
export function cornerSplays(ctx: PlotCtx): Ring[] {
  const n = ctx.edges.length;
  const out: Ring[] = [];
  const ok = (w: number | null): boolean => w !== null && w >= CORNER.minRoadWidth && w <= CORNER.maxRoadWidth;
  for (let i = 0; i < n; i++) {
    const e1 = ctx.edges[(i + n - 1) % n];
    const e2 = ctx.edges[i];
    if (e1.kind !== 'road' || e2.kind !== 'road' || e1.roadKey === e2.roadKey || !ok(e1.width) || !ok(e2.width)) continue;
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(mul(e1.dir, -1), e2.dir)))) * 180) / Math.PI;
    if (!ctx.convex[i] || angle >= CORNER.maxAngleDeg) continue;
    const v = e2.a;
    out.push([v, add(v, mul(e2.dir, CORNER.leg)), add(v, mul(e1.dir, -CORNER.leg))]);
  }
  return out;
}

/** Parts whose union is every point within each edge's setback (rects per edge, disks where caps matter). */
export function setbackParts(ctx: PlotCtx, rules: EdgeRule[]): MPoly {
  const segs = setbackSegments(ctx);
  const n = ctx.edges.length;
  const parts: MPoly = [];
  segs.forEach((s, i) => {
    const rect = segRect(s.a, s.b, rules[i].distance);
    if (rect) parts.push([rect]);
  });
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n;
    const rp = rules[p].distance;
    const rn = rules[i].distance;
    const v = ctx.edges[i].a;
    let r = 0;
    if (!ctx.convex[i]) {
      // Reflex corner with equal radii: only the sector between the two strips is open (inside the plot).
      if (rp === rn && !segs[p].extEnd && !segs[i].extStart) {
        parts.push([sector(v, rp, leftNormal(ctx.edges[i].dir), leftNormal(ctx.edges[p].dir))]);
        continue;
      }
      r = Math.max(segs[p].extEnd ? 0 : rp, segs[i].extStart ? 0 : rn);
    } else if (rp > rn && !segs[p].extEnd) r = rp;
    else if (rn > rp && !segs[i].extStart) r = rn;
    if (r > 0) parts.push([disk(v, r)]);
  }
  return parts;
}

export function footprintOf(ctx: PlotCtx, rules: EdgeRule[], splays: Ring[]): MPoly {
  return difference([[ctx.ring]], [...setbackParts(ctx, rules), ...splays.map((t) => [t])]);
}

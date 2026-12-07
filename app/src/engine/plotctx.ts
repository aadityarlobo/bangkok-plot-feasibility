// The plot in local metres: edges, roads, frontage chains and road far boundaries (SPEC 15.C, 15.D.1).

import { MODEL, RULES } from '../rules';
import type { EngineInput } from '../types';
import { add, cross, dist, dot, leftNormal, mul, rightNormal, ringPerimeter, ringSignedArea, sub, unit } from './geom';
import type { Pt, Ring } from './geom';
import { makeProjection, plotOrigin } from './project';
import type { Projection } from './project';

export interface Edge {
  /** Internal index in counter-clockwise order. */
  i: number;
  /** Index in the input. */
  orig: number;
  a: Pt;
  b: Pt;
  length: number;
  dir: Pt;
  /** Inward unit normal. */
  nIn: Pt;
  kind: 'road' | 'neighbour' | 'waterway';
  roadKey: string | null;
  roadName: string | null;
  width: number | null;
  plannedWidth: number | null;
}

/** Contiguous edges of one road (any turn), or of waterways. */
export interface Run {
  edges: number[];
  /** True when the run is the whole ring. */
  closed: boolean;
  /** Whether the first edge's start and the last edge's end are convex corners (extended there). */
  extendStart: boolean;
  extendEnd: boolean;
}

export interface Road {
  key: string;
  name: string | null;
  width: number;
  /** Extra setback from the planned road line: (planned - width) / 2 when the plan widens the road, else 0. */
  widen: number;
  plannedWidth: number | null;
  edges: number[];
  runs: Run[];
  /** Far boundary polylines, one per run, extended at open ends (SPEC 15.D.1). Uses the existing width (SPEC 16.2). */
  farBoundaries: Pt[][];
  /** Average inward normal of the longest run, and a point on it. */
  inward: Pt;
  anchor: Pt;
  /** Direction of the longest run. */
  along: Pt;
}

export interface Chain {
  roadKey: string;
  edges: number[];
  length: number;
}

export interface PlotCtx {
  proj: Projection;
  ring: Ring;
  edges: Edge[];
  area: number;
  perimeter: number;
  /** convex[i]: the corner at the start of edge i turns left (or goes straight). */
  convex: boolean[];
  roads: Road[];
  waterRuns: Run[];
  chains: Chain[];
}

export function roadKeyOf(e: { roadKey: string | null }, orig: number): string {
  return e.roadKey ?? `edge:${orig}`;
}

/** Maximal cyclic runs of consecutive edges where joins(i) says edge i joins edge i+1. */
function cyclicRuns(n: number, member: (i: number) => boolean, joins: (i: number) => boolean): { edges: number[]; closed: boolean }[] {
  const all = Array.from({ length: n }, (_, i) => i);
  if (all.every(member) && all.every(joins)) return [{ edges: all, closed: true }];
  let start = 0;
  while (start < n && member(start) && member((start + n - 1) % n) && joins((start + n - 1) % n)) start++;
  const out: { edges: number[]; closed: boolean }[] = [];
  let cur: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (!member(i)) {
      if (cur.length) out.push({ edges: cur, closed: false });
      cur = [];
      continue;
    }
    if (cur.length && !joins((i + n - 1) % n)) {
      out.push({ edges: cur, closed: false });
      cur = [];
    }
    cur.push(i);
  }
  if (cur.length) out.push({ edges: cur, closed: false });
  return out;
}

function farBoundary(edges: Edge[], run: Run, width: number): Pt[] {
  const pts: Pt[] = [];
  const segs = run.edges.map((i) => edges[i]);
  const step = (2 * Math.PI) / MODEL.circleSegments;
  const joint = (e1: Edge, e2: Edge): void => {
    const v = e2.a;
    const o1 = rightNormal(e1.dir);
    const o2 = rightNormal(e2.dir);
    const turn = cross(e1.dir, e2.dir);
    if (turn > 1e-12) {
      // Convex plot corner: the far boundary is an arc around the corner.
      const a1 = Math.atan2(o1[1], o1[0]);
      let a2 = Math.atan2(o2[1], o2[0]);
      while (a2 < a1) a2 += 2 * Math.PI;
      const k = Math.max(1, Math.ceil((a2 - a1) / step));
      for (let j = 0; j <= k; j++) {
        const a = a1 + ((a2 - a1) * j) / k;
        pts.push([v[0] + Math.cos(a) * width, v[1] + Math.sin(a) * width]);
      }
    } else {
      const denom = 1 + dot(o1, o2);
      pts.push(add(v, mul(add(o1, o2), width / Math.max(denom, 1e-9))));
    }
  };
  const first = segs[0];
  const last = segs[segs.length - 1];
  if (run.closed) {
    for (let j = 0; j < segs.length; j++) joint(segs[(j + segs.length - 1) % segs.length], segs[j]);
    pts.push(pts[0]);
    return pts;
  }
  const ext = MODEL.roadExtension;
  const start = add(first.a, mul(rightNormal(first.dir), width));
  pts.push(add(start, mul(first.dir, -ext)), start);
  for (let j = 1; j < segs.length; j++) joint(segs[j - 1], segs[j]);
  const end = add(last.b, mul(rightNormal(last.dir), width));
  pts.push(end, add(end, mul(last.dir, ext)));
  return pts;
}

/** Build the local plot. Assumes the input has passed the corner checks (at least 3 finite corners). */
export function buildPlotCtx(input: EngineInput): PlotCtx {
  const proj = makeProjection(plotOrigin(input.plot));
  const n = input.plot.length;
  let pts = input.plot.map((p) => proj.toLocal(p));
  let origOf = (k: number): number => k;
  if (ringSignedArea(pts) < 0) {
    // Normalise winding: reversed edge k runs from p[n-1-k] to p[n-2-k], which is input edge n-2-k.
    pts = pts.slice().reverse();
    origOf = (k: number): number => (((n - 2 - k) % n) + n) % n;
  }
  const edges: Edge[] = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const ie = input.edges[origOf(i)];
    const dir = unit(sub(b, a));
    return {
      i,
      orig: origOf(i),
      a,
      b,
      length: dist(a, b),
      dir,
      nIn: leftNormal(dir),
      kind: ie.kind,
      roadKey: ie.kind === 'road' ? roadKeyOf(ie, origOf(i)) : null,
      roadName: ie.kind === 'road' ? ie.roadName : null,
      width: ie.width,
      plannedWidth: ie.kind === 'road' ? ie.plannedWidth : null,
    };
  });
  const convex = edges.map((e, i) => cross(edges[(i + n - 1) % n].dir, e.dir) >= -1e-12);
  const area = ringSignedArea(pts);
  const toRun = (r: { edges: number[]; closed: boolean }): Run => ({
    edges: r.edges,
    closed: r.closed,
    extendStart: !r.closed && convex[r.edges[0]],
    extendEnd: !r.closed && convex[(r.edges[r.edges.length - 1] + 1) % n],
  });

  const keys: string[] = [];
  for (const e of edges) if (e.roadKey !== null && !keys.includes(e.roadKey)) keys.push(e.roadKey);
  const roads: Road[] = keys.map((key) => {
    const own = edges.filter((e) => e.roadKey === key);
    const width = own[0].width ?? 0;
    const plannedWidth = own.reduce<number | null>((m, e) => (e.plannedWidth !== null && (m === null || e.plannedWidth > m) ? e.plannedWidth : m), null);
    const runs = cyclicRuns(n, (i) => edges[i].roadKey === key, () => true).map(toRun);
    const longest = runs.reduce((best, r) => (runLength(edges, r) > runLength(edges, best) ? r : best), runs[0]);
    let inward: Pt = [0, 0];
    for (const i of longest.edges) inward = add(inward, mul(edges[i].nIn, edges[i].length));
    const firstPt = edges[longest.edges[0]].a;
    const lastPt = edges[longest.edges[longest.edges.length - 1]].b;
    return {
      key,
      name: own[0].roadName,
      width,
      widen: plannedWidth !== null && plannedWidth > width ? (plannedWidth - width) / 2 : 0,
      plannedWidth,
      edges: own.map((e) => e.i),
      runs,
      farBoundaries: runs.map((r) => farBoundary(edges, r, width)),
      inward: unit(inward),
      anchor: firstPt,
      along: longest.closed ? edges[longest.edges[0]].dir : unit(sub(lastPt, firstPt)),
    };
  });

  const waterRuns = cyclicRuns(n, (i) => edges[i].kind === 'waterway', () => true).map(toRun);

  const maxTurn = Math.cos((MODEL.chainTurnDeg * Math.PI) / 180);
  const chains: Chain[] = [];
  for (const key of keys) {
    const rs = cyclicRuns(
      n,
      (i) => edges[i].roadKey === key,
      (i) => dot(edges[i].dir, edges[(i + 1) % n].dir) >= maxTurn - 1e-12,
    );
    for (const r of rs) chains.push({ roadKey: key, edges: r.edges, length: r.edges.reduce((s, i) => s + edges[i].length, 0) });
  }
  return { proj, ring: pts, edges, area, perimeter: ringPerimeter(pts), convex, roads, waterRuns, chains };
}

function runLength(edges: Edge[], r: Run): number {
  return r.edges.reduce((s, i) => s + edges[i].length, 0);
}

/** Longest frontage chain on a road at least minWidth wide (existing width), or null. */
export function bestChain(ctx: PlotCtx, minWidth: number): { chain: Chain; road: Road } | null {
  let best: { chain: Chain; road: Road } | null = null;
  for (const c of ctx.chains) {
    const road = ctx.roads.find((r) => r.key === c.roadKey);
    if (!road || road.width < minWidth) continue;
    if (!best || c.length > best.chain.length) best = { chain: c, road };
  }
  return best;
}

/** The road the design is measured from: the widest, then the one with the longest frontage. */
export function primaryRoad(ctx: PlotCtx): Road {
  const len = (r: Road): number => r.edges.reduce((s, i) => s + ctx.edges[i].length, 0);
  return ctx.roads.slice().sort((p, q) => q.width - p.width || len(q) - len(p) || (p.key < q.key ? -1 : 1))[0];
}

/** Two roads meet at a plot corner when an edge of one is followed by an edge of the other. */
export function roadsMeetAtCorner(ctx: PlotCtx, r1: Road, r2: Road): boolean {
  const n = ctx.edges.length;
  return ctx.edges.some((e, i) => {
    const next = ctx.edges[(i + 1) % n];
    return (e.roadKey === r1.key && next.roadKey === r2.key) || (e.roadKey === r2.key && next.roadKey === r1.key);
  });
}

/** Height factor of the slope rule. */
export const SLOPE_FACTOR = RULES['B-HEIGHT'].params.factor;

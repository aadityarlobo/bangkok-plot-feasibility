// Varied cases on the real site data: convex and dented plots of 3 to 30 corners, 300 to 20,000 sq m,
// one to three road edges of 4 to 30 m, waterway edges, both building types and every setting.

import type { BonusPct, BonusRoute, CaseInputs, LngLat } from '../../../types';
import { pointInPoly } from '../../geom';
import { caseOf, SITE_DATA } from './site';
import type { EdgeSpec, Settings } from './site';

/** Small deterministic generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Shape = 'rect' | 'thin' | 'convex' | 'dented' | 'L' | 'U' | 'neck' | 'trapezoid';

export interface SweepCase {
  name: string;
  shape: Shape;
  inputs: CaseInputs;
  /** Local corners, metres, before projection (for scaling). */
  pts: [number, number][];
  edges: EdgeSpec[];
  centre: LngLat;
  settings: Settings;
}

function ringArea(p: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function shapePts(shape: Shape, n: number, r: () => number): [number, number][] {
  switch (shape) {
    case 'rect': {
      const w = 0.5 + r() * 1.5;
      return [
        [0, 0],
        [w, 0],
        [w, 1],
        [0, 1],
      ];
    }
    case 'thin': {
      const d = 4 + r() * 6;
      return [
        [0, 0],
        [1, 0],
        [1, d],
        [0, d],
      ];
    }
    case 'trapezoid': {
      const s = 0.1 + r() * 0.3;
      return [
        [-0.5, 0],
        [0.5, 0],
        [0.5 + s, 1.2],
        [-0.5 - s, 1.2],
      ];
    }
    case 'L': {
      const a = 0.3 + r() * 0.4;
      const b = 0.3 + r() * 0.4;
      return [
        [0, 0],
        [1, 0],
        [1, a],
        [b, a],
        [b, 1],
        [0, 1],
      ];
    }
    case 'U': {
      const a = 0.25 + r() * 0.15;
      const d = 0.3 + r() * 0.4;
      return [
        [0, 0],
        [1, 0],
        [1, 1],
        [1 - a, 1],
        [1 - a, d],
        [a, d],
        [a, 1],
        [0, 1],
      ];
    }
    case 'neck': {
      // A flag plot: a neck 0.15 to 0.35 wide reaching the road, the body behind it.
      const w = 0.15 + r() * 0.2;
      const l = 0.2 + r() * 0.4;
      return [
        [0.5 - w / 2, 0],
        [0.5 + w / 2, 0],
        [0.5 + w / 2, l],
        [1, l],
        [1, l + 1],
        [0, l + 1],
        [0, l],
        [0.5 - w / 2, l],
      ];
    }
    case 'convex':
    case 'dented': {
      const ax = 0.6 + r() * 0.8;
      const dent = shape === 'dented' ? 0.45 + r() * 0.35 : 1;
      const angles = Array.from({ length: n }, (_, i) => (2 * Math.PI * (i + 0.35 * r())) / n);
      return angles.map((a, i) => {
        const rad = shape === 'dented' && i % 2 === 1 ? dent : 1;
        return [Math.cos(a) * rad * ax, Math.sin(a) * rad];
      });
    }
  }
}

const WIDTHS = [4, 5.9, 6, 8, 9.99, 10, 11.5, 12, 14, 15, 16, 17.99, 18, 20, 24, 30];

function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length)];
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

/** A point well inside the zone. */
function zonePoint(r: () => number): LngLat {
  const polys = SITE_DATA.zone.polygons;
  const all = polys.flat(2);
  const minX = Math.min(...all.map((p) => p[0]));
  const maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1]));
  const maxY = Math.max(...all.map((p) => p[1]));
  for (;;) {
    const p: LngLat = [minX + r() * (maxX - minX), minY + r() * (maxY - minY)];
    if (polys.some((poly) => pointInPoly(p, poly))) return p;
  }
}

/** Is every corner inside the zone (checked on lon/lat, which is near enough for picking a centre). */
export function insideZone(corners: LngLat[]): boolean {
  return corners.every((c) => SITE_DATA.zone.polygons.some((poly) => pointInPoly(c, poly)));
}

export function makeCase(seed: number): SweepCase {
  const r = rng(seed);
  const shapes: Shape[] = ['rect', 'rect', 'thin', 'trapezoid', 'convex', 'convex', 'dented', 'dented', 'L', 'U', 'neck'];
  const shape = pick(r, shapes);
  const n = shape === 'convex' || shape === 'dented' ? 3 + Math.floor(r() * 28) : 0;
  const nn = shape === 'dented' && n < 6 ? 6 : n;
  let pts = shapePts(shape, nn, r);
  // Area 300 to 20,000 sq m, log-uniform.
  const area = Math.exp(Math.log(300) + r() * (Math.log(20000) - Math.log(300)));
  const k = Math.sqrt(area / Math.abs(ringArea(pts)));
  const rot = r() * 2 * Math.PI;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  pts = pts.map(([x, y]) => [round2((x * c - y * s) * k), round2((x * s + y * c) * k)]);
  if (ringArea(pts) < 0) pts.reverse();
  const m = pts.length;
  const len = (i: number): number => Math.hypot(pts[(i + 1) % m][0] - pts[i][0], pts[(i + 1) % m][1] - pts[i][1]);
  // The main road on a long edge more often than not; the neck plot's road is its first edge.
  let first = shape === 'neck' ? 0 : Math.floor(r() * m);
  if (shape !== 'neck' && r() < 0.6) first = [...Array(m).keys()].sort((a, b) => len(b) - len(a))[Math.floor(r() * Math.min(3, m))];
  const edges: EdgeSpec[] = pts.map(() => ({ kind: 'neighbour' }));
  const w1 = r() < 0.7 ? pick(r, WIDTHS) : round2(4 + r() * 26);
  const planned = r() < 0.12 && w1 < 16 ? 16 : null;
  edges[first] = { kind: 'road', road: 'main', width: w1, planned };
  const roads = 1 + Math.floor(r() * r() * 3);
  for (let j = 1; j < roads && m > 3; j++) {
    const kind = r();
    const at = kind < 0.4 ? (first + j) % m : kind < 0.7 ? (first + m - j) % m : (first + Math.floor(m / 2)) % m;
    if (edges[at].kind !== 'neighbour') continue;
    // Same road (a chain round a slight bend) or another road (a corner or a parallel road).
    edges[at] = r() < 0.3 ? { kind: 'road', road: 'main', width: w1, planned } : { kind: 'road', road: `side${j}`, width: r() < 0.7 ? pick(r, WIDTHS) : round2(4 + r() * 26) };
  }
  if (r() < 0.2) {
    const at = Math.floor(r() * m);
    if (edges[at].kind === 'neighbour') edges[at] = { kind: 'water', width: pick(r, [3, 5, 9.9, 10, 20]) };
  }
  const bonusPct = pick(r, [0, 0, 0, 5, 10, 15, 20] as BonusPct[]);
  const settings: Settings = {
    buildingType: r() < 0.5 ? 'condo' : 'office',
    floorHeight: r() < 0.5 ? pick(r, [2.8, 3, 3.2, 3.5, 4, 4.5]) : round2(2.8 + r() * 1.7),
    roofAllowance: pick(r, [0, 1.2, 1.2, 3, 6]),
    bonusPct,
    bonusRoute: bonusPct === 0 ? 'none' : pick(r, ['affordable', 'water', 'green'] as BonusRoute[]),
    sellableShare: (50 + Math.floor(r() * 41)) / 100,
    countParking: r() < 0.6,
    fireLanePlanted: r() < 0.3,
    avgUnit: pick(r, [25, 45, 60, 60, 80, 120, 200]),
  };
  // Place it: a centre inside the zone with every corner inside too.
  let centre = zonePoint(r);
  for (let tries = 0; tries < 40; tries++) {
    const inputs = caseOf(centre, pts, edges, settings);
    if (insideZone(inputs.plot.map((p) => p.at))) return { name: `case ${seed}`, shape, inputs, pts, edges, centre, settings };
    centre = zonePoint(r);
  }
  return { name: `case ${seed}`, shape, inputs: caseOf(centre, pts, edges, settings), pts, edges, centre, settings };
}

/** The same case scaled about its corners' mean. */
export function scaled(c: SweepCase, k: number): CaseInputs {
  const mx = c.pts.reduce((s, p) => s + p[0], 0) / c.pts.length;
  const my = c.pts.reduce((s, p) => s + p[1], 0) / c.pts.length;
  return caseOf(c.centre, c.pts.map(([x, y]) => [round2(mx + (x - mx) * k), round2(my + (y - my) * k)]), c.edges, c.settings);
}

/** The same case with every road widened by dw (capped at 60 m). */
export function widened(c: SweepCase, dw: number): CaseInputs {
  const edges = c.edges.map((e): EdgeSpec => (e.kind === 'road' ? { ...e, width: Math.min(60, round2(e.width + dw)) } : e));
  return caseOf(c.centre, c.pts, edges, c.settings);
}

export function withSet(c: SweepCase, s: Partial<Settings>): CaseInputs {
  return caseOf(c.centre, c.pts, c.edges, { ...c.settings, ...s });
}

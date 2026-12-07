// Plots from the break test of 7 Dec (research/break-test.md), shared by the timing, limit and offer tests.

import type { EngineInput, ResolvedEdge } from '../../types';
import { makeInput, neighbour, road, water } from './kit';

/** An 8-corner plot: a dented octagon about 70 m across on a 12 m road. */
export function eightCorners(): EngineInput {
  const pts: [number, number][] = Array.from({ length: 8 }, (_, i) => {
    const a = (2 * Math.PI * i) / 8;
    const r = i % 2 ? 30 : 36;
    return [Math.round(Math.cos(a) * r * 100) / 100, Math.round(Math.sin(a) * r * 100) / 100];
  });
  return makeInput(pts, pts.map((_, i) => (i === 0 ? road(12, 'r', 'Main road') : neighbour())));
}

/** Break-test defect 3: the 12-corner dented plot with two 9.99 m road edges (planned 16 m) and three 5 m waterways. */
export const TWELVE: [number, number][] = [
  [114.602, 0],
  [118.903, 107.061],
  [28, 48.497],
  [0, 100.658],
  [-54.862, 95.024],
  [-65.215, 37.652],
  [-56, 0],
  [-65.219, -37.654],
  [-55.476, -96.087],
  [0, -56],
  [32.931, -57.039],
  [72.681, -23.616],
];
const TWELVE_KINDS = ['n', 'road', 'n', 'n', 'water', 'n', 'road', 'n', 'n', 'water', 'water', 'n'];
export function twelveCorners(): EngineInput {
  return makeInput(
    TWELVE,
    TWELVE_KINDS.map((k) => (k === 'road' ? road(9.99, 'r0', 'R0', 16) : k === 'water' ? water(5) : neighbour())),
  );
}

/** Break-test defect 5: a 30-corner near-circular dented plot of r about 40 m, three 15 m road edges. */
export function thirtyCorners(): EngineInput {
  const pts: [number, number][] = Array.from({ length: 30 }, (_, i) => [40 * Math.cos((2 * Math.PI * i) / 30), 40 * Math.sin((2 * Math.PI * i) / 30) * (1 + 0.2 * (i % 2))]);
  return makeInput(pts, pts.map((_, i) => (i < 3 ? road(15, 'r', 'R') : neighbour())));
}

/** Small deterministic generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function snapshotPlots(): { name: string; input: EngineInput }[] {
  const r = rng(20261207);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const out: { name: string; input: EngineInput }[] = [];
  for (let k = 0; k < 50; k++) {
    const n = k % 5 === 0 ? 4 : 3 + Math.floor(r() * 12);
    const R = 18 + r() * 55;
    const dent = k % 3 === 0 ? 0.5 : 0.85;
    const pts: [number, number][] =
      k % 5 === 0
        ? (() => {
            const w = 12 + r() * 50;
            const d = 15 + r() * 60;
            return [
              [0, 0],
              [w, 0],
              [w, d],
              [0, d],
            ];
          })()
        : Array.from({ length: n }, (_, i) => {
            const a = (2 * Math.PI * (i + 0.3 * r())) / n;
            const rad = R * (dent + (1 - dent) * r());
            return [Math.round(Math.cos(a) * rad * 100) / 100, Math.round(Math.sin(a) * rad * 100) / 100];
          });
    const edges: ResolvedEdge[] = pts.map(() => neighbour());
    edges[0] = road(pick([4, 6, 8, 10, 12, 16, 18, 20, 30]), 'main', 'Main road', r() < 0.15 ? 16 : null);
    if (pts.length > 3 && r() < 0.4) edges[1] = road(pick([6, 8, 12, 18, 24]), 'side', 'Side road');
    if (pts.length > 4 && r() < 0.3) edges[3] = water(pick([5, 9.9, 12, 30]));
    out.push({
      name: `plot ${k}`,
      input: makeInput(pts, edges, {
        floorHeight: pick([2.8, 3, 3.2, 3.6, 4.5]),
        roofAllowance: pick([0, 1.2, 3]),
        buildingType: r() < 0.3 ? 'office' : 'condo',
        fireLanePlanted: r() < 0.3,
        ...(r() < 0.3 ? { bonusPct: 10 as const, bonusRoute: 'green' as const } : {}),
      }),
    });
  }
  return out;
}


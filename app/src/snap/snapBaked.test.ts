// snapPoint on the real baked data: bounds, determinism and speed. Timing limits carry generous slack so a busy
// machine does not fail the suite; the measured numbers are printed.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LngLat } from '../types';
import { parseBuildings, parseRoadAreas, parseRoads, parseZone } from '../data/parse';
import { makeProjection, pointInRing } from '../data/geo';
import { buildSnapIndex, outlineOfBuildingAt, snapPoint, type SnapResult } from './snap';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const zone = parseZone(baked('zone'));
const roads = parseRoads(baked('roads'));
const buildings = parseBuildings(baked('buildings'));
const roadAreas = parseRoadAreas(baked('road_areas'));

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

function metres(a: LngLat, b: LngLat): number {
  const p = makeProjection(a);
  const [x, y] = p.toXY(b);
  return Math.hypot(x, y);
}

describe('snapping on the baked zone', () => {
  const t0 = performance.now();
  const index = buildSnapIndex({ zone, roads, buildings }, roadAreas);
  const buildMs = performance.now() - t0;

  const outer = zone.polygons[0][0];
  const rand = rng(49);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outer) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const inZone: LngLat[] = [];
  while (inZone.length < 200) {
    const p: LngLat = [minX + rand() * (maxX - minX), minY + rand() * (maxY - minY)];
    if (pointInRing(p, outer)) inZone.push(p);
  }
  // Also 200 points within a few metres of building corners, so most queries find something.
  const nearFeatures: LngLat[] = [];
  while (nearFeatures.length < 200) {
    const b = buildings[Math.floor(rand() * buildings.length)];
    const v = b.rings[0][Math.floor(rand() * (b.rings[0].length - 1))];
    nearFeatures.push([v[0] + (rand() - 0.5) * 5e-5, v[1] + (rand() - 0.5) * 5e-5]);
  }
  const points = [...inZone, ...nearFeatures];
  const ring: LngLat[] = [inZone[0], inZone[1]];

  it('builds in well under the budget', () => {
    console.log(`snap index build: ${buildMs.toFixed(1)} ms`);
    expect(buildMs).toBeLessThan(1500); // target 300 ms
  });

  it('stays within tolerance and repeats itself, with and without a plot ring', () => {
    const tol = 3;
    let hits = 0;
    const kinds = new Map<string, number>();
    for (const [i, p] of points.entries()) {
      const ctx = i % 3 === 0 ? { ring: [ring[0], ring[1], [p[0] + 2e-4, p[1]] as LngLat] } : undefined;
      const a = snapPoint(index, p, tol, ctx);
      const b = snapPoint(index, p, tol, ctx);
      expect(b).toEqual(a);
      if (!a) continue;
      hits++;
      kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1);
      expect(metres(p, a.at)).toBeLessThanOrEqual(tol);
      expect(a.distance).toBeLessThanOrEqual(tol);
    }
    // A second index from the same data gives the same answers.
    const again = buildSnapIndex({ zone, roads, buildings }, roadAreas);
    const same = points.every((p) => JSON.stringify(snapPoint(again, p, tol)) === JSON.stringify(snapPoint(index, p, tol)));
    expect(same).toBe(true);
    console.log(`snap hits: ${hits} of ${points.length}`, Object.fromEntries(kinds));
    expect(hits).toBeGreaterThan(200);
  });

  it('answers one call in well under a millisecond', () => {
    for (const p of points) snapPoint(index, p, 3); // warm up
    const rounds = 5;
    let sink: SnapResult | null = null;
    const t = performance.now();
    for (let r = 0; r < rounds; r++) for (const p of points) sink = snapPoint(index, p, 3, { ring }) ?? sink;
    const perCall = (performance.now() - t) / (rounds * points.length);
    console.log(`snapPoint: ${(perCall * 1000).toFixed(1)} µs per call`);
    expect(perCall).toBeLessThan(2); // target well under 1 ms
  });

  it('outlines the building under a point', () => {
    const b = buildings.find((x) => x.rings[0].length >= 6)!;
    const [a, c] = [b.rings[0][0], b.rings[0][Math.floor(b.rings[0].length / 2)]];
    const mid: LngLat = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const out = outlineOfBuildingAt(index, mid);
    if (out) {
      expect(out.length).toBeGreaterThanOrEqual(3);
      expect(out.length).toBeLessThanOrEqual(b.rings[0].length);
    }
    let found = 0;
    const t = performance.now();
    for (const p of inZone) if (outlineOfBuildingAt(index, p)) found++;
    console.log(`outlineOfBuildingAt: ${found} of ${inZone.length} zone points on a building, ${((performance.now() - t) / inZone.length).toFixed(3)} ms per call`);
    expect(found).toBeGreaterThan(0);
  });
});

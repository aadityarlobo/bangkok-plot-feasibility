// Confirm-review items 3 and 6.
// 3: a design card never names a different limit from the headline: the card text is the engine's own short
//    form of the design's limit, on 200 random plots.
// 6: on an L-shaped plot with 20 m arms on a 12 m road the straight tower (B) is built (it was refused with "no floor
//    plate of the minimum size fits" while the full block built 13 floors).

import { describe, expect, it } from 'vitest';
import type { ResolvedEdge } from '../../types';
import { evaluate } from '../evaluate';
import { designLine } from '../../ui/view/model';
import { SITE, makeInput, neighbour, road, water } from './kit';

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

describe('design cards name the engine limit', () => {
  it('on 200 random plots each card is its design limit.short', () => {
    const r = rng(23);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    let cards = 0;
    const kinds = new Set<string>();
    for (let k = 0; k < 200; k++) {
      const n = 3 + Math.floor(r() * 6);
      const R = 12 + r() * 45;
      const pts: [number, number][] = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * (i + 0.3 * r())) / n;
        const rad = R * (0.6 + 0.4 * r());
        return [Math.round(Math.cos(a) * rad * 1000) / 1000, Math.round(Math.sin(a) * rad * 1000) / 1000];
      });
      const edges: ResolvedEdge[] = pts.map(() => (r() < 0.15 ? water(pick([5, 12])) : neighbour()));
      edges[0] = road(pick([6, 10, 12, 18, 30]), 'main', 'Main road');
      const result = evaluate(makeInput(pts, edges, { buildingType: pick(['condo', 'office'] as const), floorHeight: pick([2.8, 3.2, 4]) }), SITE);
      for (const d of result.designs.filter((x) => x.available)) {
        expect(d.limit, `plot ${k} ${d.id}`).not.toBeNull();
        if (!d.limit) continue;
        expect(designLine(d), `plot ${k} ${d.id}`).toBe(d.limit.short);
        expect(d.limit.short.replace(' sq m', ' sqm').split(' ').length, d.limit.short).toBeLessThanOrEqual(7);
        kinds.add(d.limit.kind);
        cards++;
      }
    }
    expect(cards).toBeGreaterThan(200);
    // The case the review found: the 9,999 sq m low-rise limit is named as such, not as a height.
    expect(kinds.has('lowriseCeiling')).toBe(true);
  }, 600000);

  it('the low-rise floor area limit is named with its figure, like the headline', () => {
    const result = evaluate(makeInput([[0, 0], [50, 0], [50, 50], [0, 50]], [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const c = result.designs.find((d) => d.id === 'C');
    expect(c?.limit?.kind).toBe('lowriseCeiling');
    // Since 9 Dec C reaches the limit on the most floors that reach it, and says so with the open ground left.
    expect(c?.limit?.sentence).toMatch(/^Reaches the 9,999 sq m low-rise limit in 7 floors, leaving [\d,]+ sq m of open ground\./);
    expect(c?.limit?.short).toBe('Reaches the 9,999 sq m low-rise limit');
    if (c) expect(designLine(c)).toBe('Reaches the 9,999 sq m low-rise limit');
  });
});

describe('straight tower (B) on an L-shaped plot', () => {
  it('20 m arms on a 12 m road: B is built when A builds', () => {
    const pts: [number, number][] = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]];
    const result = evaluate(makeInput(pts, [road(12), neighbour(), neighbour(), neighbour(), neighbour(), neighbour()]), SITE);
    const a = result.designs.find((d) => d.id === 'A');
    const b = result.designs.find((d) => d.id === 'B');
    expect(a?.available).toBe(true);
    expect(b?.reasons).toEqual([]);
    expect(b?.available).toBe(true);
    expect(b?.valid).toBe(true);
    expect(b?.floorsCount).toBeGreaterThan(0);
    expect(b?.floors.every((f) => f.area >= 300)).toBe(true);
  });
});

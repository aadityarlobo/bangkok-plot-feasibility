// Break-test defect 7: anyone who recomputes the shown ratios and caps from the shown numbers finds no
// contradiction. 200 random plots: the plot area is shown to 0.1 sq m; each cap is the ratio times the exact
// area rounded down, so it lies within the rounding of the shown area; each design's ratio is its shown floor
// area over the shown plot area, rounded down to 2 decimals, and never above the ratio in force.

import { describe, expect, it } from 'vitest';
import type { ResolvedEdge } from '../../types';
import { evaluate } from '../evaluate';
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

describe('shown numbers reconcile', () => {
  it('on 200 random plots', () => {
    const r = rng(7);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    let checked = 0;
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
      const bonus = r() < 0.4;
      const result = evaluate(makeInput(pts, edges, { floorHeight: pick([2.8, 3.2, 4]), ...(bonus ? { bonusPct: 20 as const, bonusRoute: 'green' as const } : {}) }), SITE);
      if (result.status !== 'ok' || !result.plot || !result.tracks) continue;
      checked++;
      const shown = result.plot.area;
      expect(Math.round(shown * 10) / 10).toBe(shown);
      const ratio = bonus ? 9.6 : 8;
      // Cap: the ratio times an area that rounds to the shown area, rounded down.
      const capFromShown = (x: number): number => Math.floor(ratio * x + 1e-7);
      const lo = capFromShown(shown - 0.05);
      const hi = capFromShown(shown + 0.05);
      for (const t of [result.tracks.tower, result.tracks.lowrise]) {
        // Either the ratio cap, within the rounding of the shown area, or a lower fixed limit with its reason.
        const fixed = t.id === 'tower' ? 30000 : 9999;
        if (t.cap !== fixed) {
          expect(t.cap, `plot ${k} ${t.id} cap`).toBeGreaterThanOrEqual(lo);
          expect(t.cap, `plot ${k} ${t.id} cap`).toBeLessThanOrEqual(hi);
        } else expect(hi).toBeGreaterThanOrEqual(fixed);
      }
      const zfar = result.rules.find((x) => x.ruleId === 'Z-FAR');
      expect(zfar?.required.text).toContain(`plot area ${shown.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} sq m`);
      expect(zfar?.required.text).toContain('(rounded down)');
      for (const d of result.designs.filter((x) => x.available)) {
        expect(d.far, `plot ${k} ${d.id} ratio`).toBe(Math.floor((d.floorArea / shown) * 100 + 1e-7) / 100);
        expect(d.far).toBeLessThanOrEqual(ratio);
        expect(d.floorArea).toBeLessThanOrEqual(result.tracks[d.track].cap);
      }
    }
    expect(checked).toBeGreaterThan(150);
  }, 600000);
});

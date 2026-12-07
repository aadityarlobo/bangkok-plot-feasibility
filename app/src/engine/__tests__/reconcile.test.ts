// Break-test defect 7 and confirm-review item 2: anyone who recomputes the shown ratios and caps from the shown
// numbers finds no contradiction. 300 random plots: the plot area is shown to 0.1 sq m and that shown figure is
// the plot area of every rule; each cap is exactly the ratio times the shown area, rounded down (unless a lower
// fixed limit replaces it); each design's ratio is its shown floor area over the shown plot area, rounded down
// to 2 decimals, and never above the ratio in force.

import { describe, expect, it } from 'vitest';
import type { ResolvedEdge } from '../../types';
import { evaluate } from '../evaluate';
import { SITE, makeInput, neighbour, rect, road, water } from './kit';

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
  it('on the review cases: 25 x 50 m, 477.0 sq m, 386.4 sq m with a 5% bonus', () => {
    const cases: { pts: [number, number][]; area: number; bonus: 0 | 5; cap: number }[] = [
      // 8 x 1,250.0 = 10,000 (was 9,999 from an unrounded 1,249.9999).
      { pts: rect(25, 50), area: 1250, bonus: 0, cap: 10000 },
      // 8 x 477.0 = 3,816 (was 3,815).
      { pts: rect(18, 26.5), area: 477, bonus: 0, cap: 3816 },
      // 8 x 1.05 x 386.4 = 3,245.76, rounded down 3,245 (was 3,246).
      { pts: rect(16.1, 24), area: 386.4, bonus: 5, cap: 3245 },
    ];
    for (const c of cases) {
      const r = evaluate(makeInput(c.pts, [road(14), neighbour(), neighbour(), neighbour()], c.bonus ? { bonusPct: c.bonus, bonusRoute: 'green' } : {}), SITE);
      expect(r.plot?.area).toBe(c.area);
      expect(r.tracks?.tower.cap).toBe(c.cap);
      expect(r.tracks?.tower.cap).toBe(Math.floor(8 * (1 + c.bonus / 100) * c.area + 1e-7));
    }
  });

  it('on 300 random plots', () => {
    const r = rng(7);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    let checked = 0;
    for (let k = 0; k < 300; k++) {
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
      // Cap: exactly the ratio times the shown area, rounded down.
      const fromShown = Math.floor(ratio * shown + 1e-7);
      for (const t of [result.tracks.tower, result.tracks.lowrise]) {
        // Either the ratio cap from the shown area, or a lower fixed limit that the shown area exceeds.
        const fixed = t.id === 'tower' ? 30000 : 9999;
        if (t.cap !== fixed) expect(t.cap, `plot ${k} ${t.id} cap`).toBe(fromShown);
        else expect(fromShown, `plot ${k} ${t.id} fixed limit`).toBeGreaterThanOrEqual(fixed);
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
    expect(checked).toBeGreaterThan(225);
  }, 600000);
});

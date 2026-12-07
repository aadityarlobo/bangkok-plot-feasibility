// Property tests on random plots (SPEC 11): convex, dented, thin, tiny and 30-corner plots.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EngineInput, ResolvedEdge } from '../../types';
import { evaluate } from '../evaluate';
import { pointInPoly, pointSegDist, ringSignedArea } from '../geom';
import type { Pt } from '../geom';
import { selfCrossing } from '../validate';
import type { EngineResult, LngLatMulti } from '../types';
import { SITE, frame, makeInput, neighbour, road, water } from './kit';

const SEED = 20261207;
const TOL = 0.02;

const ringFromPolar = (angles: number[], radii: number[], sx = 1, sy = 1): [number, number][] =>
  angles.map((a, i): [number, number] => [Math.round(Math.cos(a) * radii[i] * sx * 100) / 100, Math.round(Math.sin(a) * radii[i] * sy * 100) / 100]);

const sortedAngles = (n: number): fc.Arbitrary<number[]> =>
  fc.array(fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), { minLength: n, maxLength: n }).map((a) => a.slice().sort((x, y) => x - y));

const convexPlot = fc.integer({ min: 3, max: 12 }).chain((n) =>
  fc.tuple(sortedAngles(n), fc.double({ min: 15, max: 80, noNaN: true }), fc.double({ min: 15, max: 80, noNaN: true })).map(([a, rx, ry]) => ringFromPolar(a, a.map(() => 1), rx, ry)),
);

const dentedPlot = (minN: number, maxN: number): fc.Arbitrary<[number, number][]> =>
  fc.integer({ min: minN, max: maxN }).chain((n) =>
    fc.tuple(fc.double({ min: 20, max: 70, noNaN: true }), fc.array(fc.double({ min: 0.45, max: 1, noNaN: true }), { minLength: n, maxLength: n })).map(([R, f]) =>
      ringFromPolar(
        Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n),
        f.map((x) => x * R),
      ),
    ),
  );

const rotated = (pts: [number, number][], angle: number): [number, number][] =>
  pts.map(([x, y]): [number, number] => [Math.round((x * Math.cos(angle) - y * Math.sin(angle)) * 100) / 100, Math.round((x * Math.sin(angle) + y * Math.cos(angle)) * 100) / 100]);

const thinPlot = fc
  .tuple(fc.double({ min: 6, max: 20, noNaN: true }), fc.double({ min: 20, max: 150, noNaN: true }), fc.double({ min: 0, max: Math.PI, noNaN: true }))
  .map(([w, d, a]) => rotated([[0, 0], [w, 0], [w, d], [0, d]], a));

const tinyPlot = fc.tuple(fc.double({ min: 100, max: 300, noNaN: true }), fc.double({ min: 8, max: 15, noNaN: true })).map(([area, w]): [number, number][] => [[0, 0], [w, 0], [w, area / w], [0, area / w]]);

const settings = fc.record({
  width: fc.constantFrom(4, 6, 8, 10, 12, 16, 20, 30),
  secondRoad: fc.option(fc.tuple(fc.integer({ min: 1, max: 40 }), fc.constantFrom(6, 8, 12, 18, 24)), { nil: null }),
  waterEdge: fc.option(fc.integer({ min: 1, max: 40 }), { nil: null }),
  floorHeight: fc.constantFrom(2.8, 3, 3.2, 3.6, 4.5),
  roofAllowance: fc.constantFrom(0, 1.2, 3),
  bonus: fc.constantFrom<[0 | 5 | 10 | 15 | 20, 'none' | 'affordable' | 'water' | 'green']>([0, 'none'], [10, 'affordable'], [20, 'green'], [5, 'water']),
  fireLanePlanted: fc.boolean(),
  office: fc.boolean(),
});

function inputFor(pts: [number, number][], s: SettingsValue): EngineInput {
  const n = pts.length;
  const edges: ResolvedEdge[] = pts.map(() => neighbour());
  edges[0] = road(s.width, 'main', 'Main');
  if (s.secondRoad && n > 2) edges[s.secondRoad[0] % n || 1] = road(s.secondRoad[1], 'side', 'Side');
  if (s.waterEdge && n > 3) {
    const i = s.waterEdge % n || 2;
    if (edges[i].kind === 'neighbour') edges[i] = water(12);
  }
  return makeInput(pts, edges, {
    floorHeight: s.floorHeight,
    roofAllowance: s.roofAllowance,
    bonusPct: s.bonus[0],
    bonusRoute: s.bonus[1],
    fireLanePlanted: s.fireLanePlanted,
    buildingType: s.office ? 'office' : 'condo',
  });
}

type SettingsValue = typeof settings extends fc.Arbitrary<infer T> ? T : never;

function insidePlot(pts: [number, number][], multi: LngLatMulti): boolean {
  const f = frame(pts);
  const ring: Pt[] = pts;
  return multi.every((poly) =>
    poly.every((r) =>
      r.every((q) => {
        const p = f.toLocal(q);
        return pointInPoly(p, [ring]) || ring.some((a, i) => pointSegDist(p, a, ring[(i + 1) % ring.length]) <= TOL);
      }),
    ),
  );
}

function checkResult(pts: [number, number][], r: EngineResult): void {
  if (r.status !== 'ok' || !r.tracks) return;
  for (const t of [r.tracks.tower, r.tracks.lowrise]) {
    // Slices never leave the plot and never grow with height.
    t.slices.forEach((s, k) => {
      expect(insidePlot(pts, s.polygons), `slice ${t.id} ${s.level} leaves the plot`).toBe(true);
      if (k > 0) expect(s.area, `slice ${t.id} ${s.level} grows`).toBeLessThanOrEqual(t.slices[k - 1].area);
    });
  }
  for (const d of r.designs) {
    if (!d.available) {
      expect(d.reasons.length, `${d.id} unavailable without a reason`).toBeGreaterThan(0);
      continue;
    }
    // Every built design passes every pass/fail row of its own checklist.
    const failed = d.checklist.filter((c) => c.pass === false).map((c) => `${c.label}: ${c.provided} ${c.note}`);
    expect(failed, `design ${d.id} fails its own checklist`).toEqual([]);
    // Floor area never exceeds the cap of its track.
    expect(d.floorArea).toBeLessThanOrEqual(r.tracks[d.track].cap);
    // Totals equal the sum of the displayed rows.
    expect(d.floors.reduce((s, f) => s + f.area, 0)).toBe(d.floorArea);
    let run = 0;
    for (const f of d.floors) {
      run += f.area;
      expect(f.runningTotal).toBe(run);
      expect(insidePlot(pts, f.polygons), `design ${d.id} floor ${f.level} leaves the plot`).toBe(true);
    }
  }
}

const valid = (pts: [number, number][]): boolean => pts.length >= 3 && Math.abs(ringSignedArea(pts)) > 1 && !selfCrossing(pts);

function run(name: string, arb: fc.Arbitrary<[number, number][]>, numRuns: number): void {
  it(
    `${name}: never throws, deterministic, slices inside and shrinking, designs pass their rows, totals add up`,
    () => {
      fc.assert(
        fc.property(arb.filter(valid), settings, (pts, s) => {
          const input = inputFor(pts, s);
          const r = evaluate(input, SITE);
          expect(['ok', 'invalid']).toContain(r.status);
          checkResult(pts, r);
          expect(JSON.stringify(evaluate(input, SITE))).toBe(JSON.stringify(r));
        }),
        { seed: SEED, numRuns, endOnFailure: true },
      );
    },
    600000,
  );
}

describe('random plots', () => {
  run('convex plots', convexPlot, 30);
  run('dented plots', dentedPlot(5, 14), 25);
  run('thin plots', thinPlot, 25);
  run('tiny plots', tinyPlot, 20);
  run('30-corner plots', dentedPlot(30, 30), 10);
});

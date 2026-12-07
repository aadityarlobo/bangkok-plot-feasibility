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
    // Offered means exactly "every pass/fail row passes" (break-test defect 3): no design is available and invalid.
    expect(d.available, `design ${d.id} available but not valid: ${d.reasons.join(' ')}`).toBe(d.valid);
    if (!d.available) {
      expect(d.reasons.length, `${d.id} unavailable without a reason`).toBeGreaterThan(0);
      continue;
    }
    expect(d.limit, `design ${d.id} without a limit`).not.toBeNull();
    expect(d.limit?.unusedArea).toBe(Math.max(0, r.tracks[d.track].cap - d.floorArea));
    // Every built design passes every pass/fail row of its own checklist.
    const failed = d.checklist.filter((c) => c.pass === false).map((c) => `${c.label}: ${c.provided} ${c.note}`);
    expect(failed, `design ${d.id} fails its own checklist`).toEqual([]);
    // A tower-track design offered beside an offered low-rise design is a real tower (defect 8).
    if (d.track === 'tower' && r.designs.some((x) => x.track === 'lowrise' && x.available)) expect(d.highRise || d.extraLarge, `${d.id} small tower offered`).toBe(true);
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
  // The low-rise track is allowed exactly when C is offered, and D never blames an offered C.
  const c = r.designs.find((x) => x.id === 'C');
  const dd = r.designs.find((x) => x.id === 'D');
  if (c && dd) {
    expect(r.tracks.lowrise.allowed).toBe(c.available);
    if (c.available) expect(dd.reasons.join(' ')).not.toMatch(/C does not fit|C is not available/);
  }
}

/**
 * The break tester's features (defect 3): one road key on several separate runs, planned widenings, narrow
 * waterways and widths on the thresholds (9.99, 10, 17.99, 18).
 */
const testerSettings = fc.record({
  width: fc.constantFrom(9.99, 10, 12, 17.99, 18),
  planned: fc.option(fc.constantFrom(12, 16, 20), { nil: null }),
  roadEdges: fc.array(fc.integer({ min: 0, max: 40 }), { minLength: 1, maxLength: 3 }),
  waterEdges: fc.array(fc.integer({ min: 0, max: 40 }), { maxLength: 3 }),
  water: fc.constantFrom(5, 9.9, 10, 30),
  floorHeight: fc.constantFrom(2.8, 3.2, 4.5),
  roofAllowance: fc.constantFrom(0, 1.2, 6),
  bonus: fc.constantFrom<[0 | 10 | 20, 'none' | 'green']>([0, 'none'], [10, 'green'], [20, 'green']),
  office: fc.boolean(),
});
type TesterSettings = typeof testerSettings extends fc.Arbitrary<infer T> ? T : never;

function testerInput(pts: [number, number][], s: TesterSettings): EngineInput {
  const n = pts.length;
  const edges: ResolvedEdge[] = pts.map(() => neighbour());
  for (const i of s.waterEdges) edges[i % n] = water(s.water);
  for (const i of s.roadEdges) edges[i % n] = road(s.width, 'r0', 'Main road', s.planned);
  return makeInput(pts, edges, { floorHeight: s.floorHeight, roofAllowance: s.roofAllowance, bonusPct: s.bonus[0], bonusRoute: s.bonus[1], buildingType: s.office ? 'office' : 'condo' });
}

/** The tester's 12-corner plot, in the form the generator above produces (edge 1 and 6 on one road). */
const TESTER_12: [[number, number][], TesterSettings] = [
  [[114.602, 0], [118.903, 107.061], [28, 48.497], [0, 100.658], [-54.862, 95.024], [-65.215, 37.652], [-56, 0], [-65.219, -37.654], [-55.476, -96.087], [0, -56], [32.931, -57.039], [72.681, -23.616]].map(([x, y]): [number, number] => [x, y]),
  { width: 9.99, planned: 16, roadEdges: [1, 6], waterEdges: [4, 9, 10], water: 5, floorHeight: 3.2, roofAllowance: 1.2, bonus: [0, 'none'], office: false },
];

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
  it(
    "the break tester's features: split road runs, planned widenings, 5 m waterways, threshold widths",
    () => {
      fc.assert(
        fc.property(dentedPlot(6, 14).filter(valid), testerSettings, (pts, s) => {
          const r = evaluate(testerInput(pts, s), SITE);
          expect(['ok', 'invalid']).toContain(r.status);
          checkResult(pts, r);
        }),
        { seed: SEED, numRuns: 40, endOnFailure: true, examples: [TESTER_12] },
      );
    },
    600000,
  );
});

// The failing inputs of research/spec-review.md findings 1 to 8, 10, 11, 14 and 17, each turned into a test.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { pointInPoly } from '../geom';
import type { Poly } from '../geom';
import { buildEnv } from '../env';
import { mpolyPoints } from '../geom';
import { heightModel, slopeCut } from '../height';
import { buildPlotCtx } from '../plotctx';
import { footprintOf, lowriseSetbacks, neighbourSetback, towerSetbacks } from '../setbacks';
import type { Design, EngineResult } from '../types';
import { SITE, frame, makeInput, neighbour, rect, road, workedExample } from './kit';

const design = (r: EngineResult, id: string): Design => {
  const d = r.designs.find((x) => x.id === id);
  if (!d) throw new Error(`no design ${id}`);
  return d;
};
const allPass = (d: Design): void => {
  for (const row of d.checklist) if (row.pass !== null) expect(row.pass, `${d.id} ${row.label}: ${row.note}`).toBe(true);
};

describe('finding 1: fire lane against planted share', () => {
  it('design A on the worked example passes its own planted-share row with the lane not counted', () => {
    const r = evaluate(workedExample(), SITE);
    const a = design(r, 'A');
    expect(a.valid).toBe(true);
    allPass(a);
    // The plate gave up rear ground so planting fits beyond the 6 m lane band.
    expect(a.groundCoverage).toBeLessThan(776);
    expect(a.plantedProvided).toBeGreaterThanOrEqual(a.plantedRequired);
  });

  it('with the lane counted as planted, A keeps the full 776 sq m footprint', () => {
    const r = evaluate(workedExample({ fireLanePlanted: true }), SITE);
    expect(design(r, 'A').groundCoverage).toBe(776);
    allPass(design(r, 'A'));
  });
});

describe('finding 2: low-rise coverage', () => {
  it('40 x 40 plot on a 12 m road: C covers at most 1,120 sq m and passes open space', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const c = design(r, 'C');
    expect(c.valid).toBe(true);
    expect(c.groundCoverage).toBeLessThanOrEqual(1600 - Math.ceil(0.3 * 1600));
    expect(c.openProvided).toBeGreaterThanOrEqual(c.openRequired);
    allPass(c);
  });
});

describe('finding 3: B and the facade rule', () => {
  it('B on the worked example is not placed at the rear and passes the road-facing line row', () => {
    const r = evaluate(workedExample(), SITE);
    const b = design(r, 'B');
    expect(b.checklist.find((x) => x.ruleId === 'B-FACADE')?.pass).toBe(true);
    allPass(b);
  });
});

describe('finding 4: low-rise side and road setbacks', () => {
  it('(a) a 7-storey, 22.4 m building keeps 3 m from neighbours on every floor', () => {
    expect(neighbourSetback(7, 22.4)).toBe(3);
    const r = evaluate(makeInput(rect(40, 40), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const c = design(r, 'C');
    expect(c.floorsCount).toBe(7);
    expect(r.tracks?.lowrise.setbacks.filter((s) => s.edgeIndex > 0).map((s) => s.distance)).toEqual([3, 3, 3]);
  });

  it('(b) 2.8 m floors: the 3rd storey (top at 8.4 m) already needs 3 m', () => {
    expect(neighbourSetback(3, 8.4)).toBe(3);
    expect(neighbourSetback(2, 5.6)).toBe(2);
  });

  it('(c) 12 m road, 19.2 m building: road setback 2 m (all-around rule), not 1.2 m', () => {
    const ctx = buildPlotCtx(makeInput(rect(40, 40), [road(12), neighbour(), neighbour(), neighbour()]));
    expect(lowriseSetbacks(ctx, 6, 19.2)[0].distance).toBe(2);
    expect(lowriseSetbacks(ctx, 4, 12.8)[0].distance).toBeCloseTo(1.2, 9);
  });
});

describe('finding 5: slope measured to the far boundary of the road', () => {
  // Road edges (0,0)->(10,0)->(15,-5)->(30,-5) on one 10 m road; plot above. The far boundary is the
  // chain offset 10 m: y = -10 up to the mitre point (5.86, -10), the offset diagonal, an arc, then y = -15.
  const pts: [number, number][] = [[0, 0], [10, 0], [15, -5], [30, -5], [30, 40], [0, 40]];
  const input = makeInput(pts, [road(10), road(10), road(10), neighbour(), neighbour(), neighbour()]);
  const env = buildEnv(input, SITE);
  const f = frame(pts);
  const F = footprintOf(env.ctx, towerSetbacks(env.ctx, false), []);
  const hm = heightModel(env.ctx, mpolyPoints(F));
  const allowedAt = (t: number, p: [number, number]): boolean => {
    const local = env.ctx.proj.toLocal(f.toLngLat(p));
    return slopeCut(F, hm, t).some((poly) => pointInPoly(local, poly));
  };

  it('a point behind the dented part follows the lower road line, not the extension of the first edge', () => {
    // (20, 10): 25 m from the y = -15 line and 24.5 m from the mitre point: limit 49 m (the first edge's
    // line extended would give 2 x (10 + 10) = 40 m).
    const mitreX = 10 - 10 * Math.SQRT2 + 10;
    const d = Math.hypot(20 - mitreX, 10 + 10);
    expect(d).toBeCloseTo(24.5, 1);
    expect(allowedAt(2 * d - 0.3, [20, 10])).toBe(true);
    expect(allowedAt(2 * d + 0.3, [20, 10])).toBe(false);
  });

  it('a point behind the first edge gets that edge\'s limit: (8, 10) is 20.1 m from the mitre point', () => {
    const mitreX = 10 - 10 * Math.SQRT2 + 10;
    const d = Math.hypot(8 - mitreX, 20);
    expect(allowedAt(2 * d - 0.3, [8, 10])).toBe(true);
    expect(allowedAt(2 * d + 0.3, [8, 10])).toBe(false);
  });

  it('the whole evaluation runs and every design passes its rows', () => {
    const r = evaluate(input, SITE);
    expect(r.status).toBe('ok');
    for (const d of r.designs) if (d.available) allPass(d);
  });
});

describe('finding 6: two roads', () => {
  it('two edges on the same road are one road', () => {
    const pts: [number, number][] = [[0, 0], [20, 0], [40, 1], [40, 40], [0, 40]];
    const r = evaluate(makeInput(pts, [road(12, 'soi'), road(12, 'soi'), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.heightMode).toBe('single');
  });

  it('corner plot with a short building along the narrower road: the wider road governs the whole plot', () => {
    const r = evaluate(makeInput(rect(40, 60), [road(30, 'main'), road(6, 'side'), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.heightMode).toBe('wider');
    const row = design(r, 'A').checklist.find((x) => x.ruleId === 'B-HEIGHT-2');
    expect(row?.pass).toBe(true);
  });

  it('deep corner plot (building over 60 m along the narrow road): each point follows its nearest road', () => {
    const pts: [number, number][] = [[0, 0], [40, 0], [40, 20], [40, 90], [0, 90]];
    const r = evaluate(makeInput(pts, [road(30, 'main'), road(6, 'side'), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.heightMode).toBe('nearest');
    for (const d of r.designs) if (d.available) allPass(d);
  });
});

describe('finding 7: roof allowance', () => {
  it('11 floors at 35.2 m fit the 36 m front limit only without the 1.2 m roof allowance', () => {
    const withRoof = evaluate(workedExample(), SITE).tracks?.tower.slices ?? [];
    const noRoof = evaluate(workedExample({ roofAllowance: 0 }), SITE).tracks?.tower.slices ?? [];
    expect(withRoof[10].area).toBeLessThan(776);
    expect(noRoof[10].area).toBe(776);
  });
});

describe('finding 8: split frontage', () => {
  it('(0,0)->(6.5,0.4)->(13,0) is one 13 m frontage: tower allowed', () => {
    // Two edges trace the road; the plot widens behind the 13 m frontage.
    const pts: [number, number][] = [[0, 0], [6.5, 0.4], [13, 0], [40, 40], [0, 40]];
    const r = evaluate(makeInput(pts, [road(12), road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(Math.max(...(r.plot?.edges.filter((e) => e.kind === 'road').map((e) => e.length) ?? []))).toBeLessThan(12);
    expect(r.plot?.frontages[0].length).toBeCloseTo(13.02, 2);
    expect(r.tracks?.tower.allowed).toBe(true);
    expect(r.rules.find((x) => x.ruleId === 'B-FRONT')?.valueUsed.number).toBeCloseTo(13.02, 2);
    // On a plot this narrow at the road, 6 m side setbacks leave no tower face near the road: the tower
    // designs are refused by the road-facing line rule, with that reason, not by the frontage test.
    for (const d of r.designs.filter((x) => x.track === 'tower')) {
      if (!d.available) expect(d.reasons.join(' ')).toMatch(/road-facing line/);
    }
  });
});

describe('finding 10: setback strips and plate clean-up', () => {
  it('a road setback continues past an obtuse corner (no round under-cut)', () => {
    // Road edge (0,0)-(20,0) with a 5 m setback; neighbour edge to (60,30) with 2 m.
    const pts: [number, number][] = [[0, 0], [20, 0], [60, 30], [0, 30]];
    const ctx = buildPlotCtx(makeInput(pts, [road(2), neighbour(), neighbour(), neighbour()]));
    const rules = ctx.edges.map((e) => ({ distance: e.kind === 'road' ? 5 : 2, ruleIds: [] }));
    const F = footprintOf(ctx, rules, []);
    // (22.04, 4.78) is 5.2 m from the corner (outside a round cap) but 4.78 m from the road line.
    const f = frame(pts);
    const local = ctx.proj.toLocal(f.toLngLat([22.04, 4.78]));
    expect(F.some((p) => pointInPoly(local, p))).toBe(false);
    const inside = ctx.proj.toLocal(f.toLngLat([22.04, 5.3]));
    expect(F.some((p) => pointInPoly(inside, p))).toBe(true);
  });

  it('a 5 m-wide arm is removed from the tower plate (no part narrower than 8 m)', () => {
    // 40 x 40 block with a 17 m x 30 m arm; the arm is 5 m wide after 6 m setbacks.
    const pts: [number, number][] = [[0, 0], [40, 0], [40, 40], [32, 40], [32, 70], [15, 70], [15, 40], [0, 40]];
    const r = evaluate(makeInput(pts, [road(12), neighbour(), neighbour(), neighbour(), neighbour(), neighbour(), neighbour(), neighbour()]), SITE);
    const f = frame(pts);
    const fp = r.tracks?.tower.footprint ?? [];
    const inArm = fp.some((poly) => pointInPoly([23.5, 60], poly.map((ring) => ring.map(f.toLocal)) as Poly));
    expect(inArm).toBe(false);
    // The 28 x 28 block keeps a little of the arm's mouth where an 8 m wide plate still fits, far less than the 5 x 24 m arm.
    expect(r.tracks?.tower.footprintArea).toBeLessThan(28 * 28 + 5 * 24);
  });
});

describe('finding 11: projection', () => {
  it('the worked example reads 1,598.4 sq m, not 6 sq m more', () => {
    // Independent check of the ellipsoid projection is in project.test.ts; here the plot facts agree.
    // Shown to 0.1 sq m since the break test (defect 7).
    expect(evaluate(workedExample(), SITE).plot?.area).toBe(1598.4);
  });
});

describe('finding 14: floor areas add up at the cap', () => {
  it('rows sum to the total and the total lands on the cap rounded down', () => {
    const r = evaluate(makeInput(rect(42, 42), [road(30), neighbour(), neighbour(), neighbour()]), SITE);
    const a = design(r, 'A');
    expect(a.floors.reduce((s, f) => s + f.area, 0)).toBe(a.floorArea);
    const cap = r.tracks?.tower.cap ?? 0;
    // 8 x 1,764 = 14,112; the projected plot reads a hair under 1,764, so the cap is 14,111 or 14,112.
    expect(cap === 14111 || cap === 14112).toBe(true);
    // The exact total may not pass the legal cap, so it lands on it less the rounding of the rows below (half a sq m each at most).
    expect(a.floorArea).toBeLessThanOrEqual(cap);
    expect(cap - a.floorArea).toBeLessThanOrEqual(Math.ceil(a.floorsCount / 2));
    expect(a.checklist.find((x) => x.ruleId === 'Z-FAR')?.pass).toBe(true);
  });
});

describe('finding 17: designs defined, and "no design fits" is a result', () => {
  it('D leaves at least max(40% of the plot, C open + 10% of the plot) open', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(8), neighbour(), neighbour(), neighbour()]), SITE);
    const c = design(r, 'C');
    const d = design(r, 'D');
    expect(d.valid).toBe(true);
    expect(d.openProvided).toBeGreaterThanOrEqual(Math.max(0.4 * 1600, c.openProvided + 0.1 * 1600) - 1);
  });

  it('a 9 m wide plot on a 4 m road: no design fits, with a reason per track', () => {
    const r = evaluate(makeInput(rect(9, 30), [road(4), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.status).toBe('ok');
    expect(r.designs.every((d) => !d.available)).toBe(true);
    expect(r.tracks?.tower.reasons.length).toBeGreaterThan(0);
    expect(r.tracks?.lowrise.reasons.length).toBeGreaterThan(0);
    for (const d of r.designs) expect(d.reasons.length).toBeGreaterThan(0);
  });
});

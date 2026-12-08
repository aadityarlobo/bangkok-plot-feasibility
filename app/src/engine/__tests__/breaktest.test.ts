// The engine defects of the independent break test of 7 Dec (research/break-test.md), each with the
// tester's own input. Each of these failed before the fix.

import { describe, expect, it } from 'vitest';
import type { EngineInput } from '../../types';
import { buildEnv } from '../env';
import { SMALL_TOWER_REASON, evaluate, settleSmallTowers } from '../evaluate';
import { parseDecimal } from '../parse';
import { lowriseTrack, towerTrack } from '../tracks';
import { pushDesign } from '../push';
import type { Design, EngineResult } from '../types';
import { SITE, makeInput, neighbour, rect, road, water, workedExample } from './kit';
import { twelveCorners } from './plots';

const get = (r: EngineResult, id: Design['id']): Design => {
  const d = r.designs.find((x) => x.id === id);
  if (!d) throw new Error(`no design ${id}`);
  return d;
};
const row = (r: EngineResult, ruleId: string, track: 'tower' | 'lowrise' | null = null) => r.rules.find((x) => x.ruleId === ruleId && (track === null || x.track === track));
const offered = (d: Design): boolean => d.available && d.valid;

/** Every offered design and allowed track has a precise limit that agrees with the numbers and the rule rows. */
function limitsAgree(r: EngineResult): void {
  if (!r.tracks) return;
  for (const d of r.designs) {
    if (!offered(d)) continue;
    expect(d.limit, `${d.id} has no limit`).not.toBeNull();
    expect(d.limit?.unusedArea).toBe(Math.max(0, r.tracks[d.track].cap - d.floorArea));
    expect(d.limit?.sentence).toMatch(/^[A-Z].*\.$/);
  }
  for (const t of [r.tracks.tower, r.tracks.lowrise]) {
    if (!t.allowed || !t.limit) continue;
    expect(t.binding, `${t.id} binding lists its limit's rule`).toContain(t.limit.ruleId);
    const slope = row(r, 'B-HEIGHT', t.id);
    if (slope) expect(slope.binding, `${t.id} slope row`).toBe(t.binding.includes('B-HEIGHT'));
  }
}

describe('defect 2: what limits the plot', () => {
  it('facade rule on 16 x 80 and 14 x 80 plots on a 10 m road: the facade and the 23 m ceiling, not the slope', () => {
    for (const w of [16, 14]) {
      const r = evaluate(makeInput(rect(w, 80), [road(10), neighbour(), neighbour(), neighbour()]), SITE);
      const c = get(r, 'C');
      expect(c.limit?.kind).toBe('facade');
      expect(c.limit?.ruleId).toBe('B-FACADE');
      expect(c.limit?.sentence).toMatch(/^The road-facing line rule .* trims the ground plate to [\d,]+ sq m and the low-rise limit of 23 m stops the building at 7 floors; [\d,]+ sq m of the allowed [\d,]+ sq m cannot be used\.$/);
      expect(row(r, 'B-HEIGHT', 'lowrise')?.binding).toBe(false);
      expect(row(r, 'B-HEIGHT', 'lowrise')?.valueUsed.text).not.toMatch(/slope stops/);
      expect(row(r, 'B-FACADE')?.binding).toBe(true);
      limitsAgree(r);
    }
  });

  it('open space on the triangle on a 20 m road: open space, not the slope', () => {
    const r = evaluate(makeInput([[0, 0], [60, 0], [30, 50]], [road(20), neighbour(), neighbour()]), SITE);
    const c = get(r, 'C');
    expect(c.floorsCount).toBe(7);
    expect(c.floorArea).toBe(7350);
    expect(c.limit?.kind).toBe('openSpace');
    expect(c.limit?.sentence).toBe('Open space (30% of the plot area, 450 sq m) trims the ground plate to 1,050 sq m and the low-rise limit of 23 m stops the building at 7 floors; 2,649 sq m of the allowed 9,999 sq m cannot be used.');
    expect(r.tracks?.lowrise.binding).not.toContain('B-HEIGHT');
    limitsAgree(r);
  });

  it('planted share on 30 x 40 on a 12 m road: the sentence names planted ground, and the slope as well', () => {
    const r = evaluate(makeInput(rect(30, 40), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const a = get(r, 'A');
    expect(a.floorArea).toBe(5610);
    expect(a.limit?.kind).toBe('planted');
    expect(a.limit?.sentence).toBe('Planted ground (50% of the required open space, 180 sq m) trims the ground plate to 414 sq m and the height slope stops the building at 14 floors; 3,990 sq m of the allowed 9,600 sq m cannot be used.');
    expect(r.tracks?.tower.binding).toEqual(expect.arrayContaining(['Z-GREEN', 'B-HEIGHT']));
    expect(row(r, 'Z-GREEN')?.binding).toBe(true);
    limitsAgree(r);
  });

  it('a slope-only stop reads as the brief gives it', () => {
    const b = get(evaluate(workedExample(), SITE), 'B');
    expect(b.limit?.kind).toBe('slope');
    // B is the straight tower: one plate on every floor, so the sentence says why a taller one would hold less.
    expect(b.name).toBe('Straight tower');
    expect(b.limit?.sentence).toMatch(/^The height slope stops the building at \d+ floors: a taller straight tower would need a smaller plate on every floor and hold less; [\d,]+ sq m of the allowed 12,787 sq m cannot be used\.$/);
    expect(b.limit?.short).toBe('Height slope sets plate and height');
  });

  it('corner plot in wider-road mode: the height row shows only the road that governs', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(15, 'a', 'Wide road'), neighbour(), neighbour(), road(6, 'b', 'Narrow road')]), SITE);
    expect(r.tracks?.tower.heightMode).toBe('wider');
    expect(r.tracks?.tower.governingRoadKey).toBe('a');
    expect(r.tracks?.tower.heightAtSetbackLine.map((h) => h.roadKey)).toEqual(['a']);
    expect(r.tracks?.lowrise.heightAtSetbackLine.map((h) => h.roadKey)).toEqual(['a']);
    for (const t of ['tower', 'lowrise'] as const) {
      const text = row(r, 'B-HEIGHT', t)?.valueUsed.text ?? '';
      expect(text).toMatch(/^Wide road \(15 m\) governs the whole plot: /);
      expect(text).not.toMatch(/Narrow road/);
    }
    limitsAgree(r);
  });

  it('the 10,000 sq m low-rise ceiling and the cap name themselves', () => {
    const c = get(evaluate(twelveCorners(), SITE), 'C');
    expect(c.limit?.kind).toBe('lowriseCeiling');
    expect(c.limit?.ruleId).toBe('B-XL');
    const a = get(evaluate(makeInput(rect(42, 42), [road(30), neighbour(), neighbour(), neighbour()]), SITE), 'A');
    expect(a.limit?.kind).toBe('cap');
  });
});

describe('defect 3: an offered design passes its own checklist', () => {
  const r = evaluate(twelveCorners(), SITE);

  it('on the 12-corner plot every available design passes every row, and D does not blame an available C', () => {
    expect(r.status).toBe('ok');
    for (const d of r.designs) {
      if (d.available) expect(d.checklist.filter((c) => c.pass === false).map((c) => c.label), d.id).toEqual([]);
      expect(d.available).toBe(d.valid);
    }
    const c = get(r, 'C');
    const d = get(r, 'D');
    if (c.available) expect(d.reasons.join(' ')).not.toMatch(/C is not available|C does not fit/);
    expect(r.tracks?.lowrise.allowed).toBe(offered(c));
  });

  it('C is built to pass: the road-facing line holds on the opened ground plate', () => {
    const c = get(r, 'C');
    expect(c.available && c.valid).toBe(true);
    expect(c.checklist.find((x) => x.ruleId === 'B-FACADE')?.pass).toBe(true);
  });
});

describe('defect 4: pushes', () => {
  const plots: [string, EngineInput][] = [
    ['worked example', workedExample()],
    ['40 x 40 on a 15 m road', makeInput(rect(40, 40), [road(15), neighbour(), neighbour(), neighbour()])],
    ['60 x 60 on a 20 m road', makeInput(rect(60, 60), [road(20), neighbour(), neighbour(), neighbour()])],
  ];
  for (const [name, input] of plots) {
    it(`a push of nothing returns each offered design unchanged: ${name}`, () => {
      const r = evaluate(input, SITE);
      for (const id of ['A', 'B', 'C', 'D'] as const) {
        const base = get(r, id);
        if (!base.available) continue;
        expect(pushDesign(r, id, { floorsDelta: 0, plateScale: 1 }), id).toEqual(base);
      }
    });
  }

  it('removing floors does not fail open space by rounding (480 provided, 480 required)', () => {
    const r = evaluate(workedExample(), SITE);
    const d = pushDesign(r, 'C', { floorsDelta: -6, plateScale: 1 });
    expect(d?.floorsCount).toBe(1);
    expect(d?.checklist.find((c) => c.label === 'Open space')?.pass).toBe(true);
    expect(d?.valid).toBe(true);
  });

  it('a row never shows its provided figure at or above the requirement and still fails', () => {
    const r = evaluate(workedExample(), SITE);
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      for (const push of [{ floorsDelta: -3, plateScale: 1 }, { floorsDelta: 2, plateScale: 0.95 }, { floorsDelta: 0, plateScale: 1.02 }]) {
        const d = pushDesign(r, id, push);
        for (const c of d?.checklist ?? []) {
          if (c.pass !== false || !/sq m$/.test(c.provided)) continue;
          const need = Number(/≥ ([\d,.]+)/.exec(c.required)?.[1].replace(/,/g, ''));
          const got = Number(c.provided.replace(/[^\d.]/g, ''));
          if (Number.isFinite(need)) expect(got, `${id} ${c.label}`).toBeLessThan(need);
        }
      }
    }
  });
});

describe('defect 6: plates exactly 8 m wide survive the clean-up (low-rise parts may now be 4 m wide)', () => {
  it('14.00 m and 14.01 m wide plots give the same number of floors', () => {
    const c = (w: number): Design => get(evaluate(makeInput(rect(w, 80), [road(10), neighbour(), neighbour(), neighbour()]), SITE), 'C');
    expect(c(14).floorsCount).toBe(7);
    expect(c(14.01).floorsCount).toBe(7);
    expect(c(14).floors.every((f) => f.area === 192)).toBe(true);
    // Since DECISIONS 62 low-rise parts may be 4 m wide, so a 7.99 m plate is no longer removed: 7 floors of 191 sq m.
    // The 8 m boundary still holds for the tower (review.test.ts, the 5 m arm).
    expect(c(13.99).floorsCount).toBe(7);
    expect(c(13.99).floors.every((f) => f.area === 191)).toBe(true);
  });
});

describe('defect 7: the cap and the ratio reconcile with the shown plot area', () => {
  it('the tester case: ratio is shown floor area over shown plot area, rounded down', () => {
    const pts: [number, number][] = [[16.875, 4.333], [12.511, 9.09], [6.067, 18.673], [-4.779, 14.707], [-14.378, 5.693], [-41.851, 0], [-12.661, -9.199], [-13.654, -42.021], [5.547, -17.073], [12.511, -9.09]];
    const edges = [road(17.99, 'a', 'A road', 4), road(12, 'b', 'B road'), neighbour(), neighbour(), water(5), water(5), road(12, 'c', 'C road'), road(12, 'c', 'C road'), neighbour(), neighbour()];
    const r = evaluate(makeInput(pts, edges, { floorHeight: 2.8, bonusPct: 10, bonusRoute: 'green', fireLanePlanted: true }), SITE);
    expect(r.status).toBe('ok');
    const area = r.plot?.area ?? 0;
    expect(Math.round(area * 10)).toBe(area * 10);
    for (const d of r.designs.filter(offered)) expect(d.far).toBe(Math.floor((d.floorArea / area) * 100 + 1e-7) / 100);
  });

  it('the Z-FAR row says the cap is rounded down from the shown plot area', () => {
    const r = evaluate(workedExample(), SITE);
    expect(row(r, 'Z-FAR')?.required.text).toBe('≤ 8 × plot area 1,598.4 sq m = 12,787 sq m (rounded down)');
  });
});

describe('defect 8: a tower-track design that is neither high-rise nor extra-large', () => {
  // Found by a seeded search (the tester's run #648 builds a high-rise A since the 8 m plate fix): an
  // 8-corner plot on a 16 m road whose tower stack is under 23 m and under 10,000 sq m.
  const pts: [number, number][] = [[19.201, 2.222], [8.39, 11.204], [-5.239, 22.334], [-15.144, 9.921], [-13.627, -2.711], [-12.346, -18.019], [1.957, -18.145], [11.835, -9.632]];
  const edges = pts.map((_, i) => (i === 0 ? road(16, 'main', 'Main road') : i === 4 ? road(6, 'lane', 'Lane') : neighbour()));
  const input = makeInput(pts, edges, { floorHeight: 4.5, roofAllowance: 6, bonusPct: 20, bonusRoute: 'green' });

  it('is dropped with the reason when a low-rise design is offered', () => {
    const r = evaluate(input, SITE);
    expect(r.designs.some((d) => d.track === 'lowrise' && offered(d))).toBe(true);
    for (const id of ['A', 'B'] as const) {
      const d = get(r, id);
      expect(d.available).toBe(false);
      expect(d.reasons).toEqual([SMALL_TOWER_REASON]);
    }
    // The track's frontage and setbacks still permit a tower; the summary follows the low-rise track.
    expect(r.attribution?.track).toBe('lowrise');
  });

  it('is offered, labelled as a low building under tower setbacks, when no low-rise design exists', () => {
    const env = buildEnv(input, SITE);
    const tower = towerTrack(env);
    const low = lowriseTrack(env);
    const none = { ...low, designs: low.designs.map((d) => ({ ...d, available: false, valid: false })) };
    const kept = settleSmallTowers(env, tower, none);
    const small = kept.designs.filter((d) => offered(d) && !d.highRise && !d.extraLarge);
    expect(small.length).toBeGreaterThan(0);
    for (const d of small) expect(d.classLabel).toBe('Low building under tower setbacks');
  });

  it('is never offered as a tower while a low-rise design is offered', () => {
    for (const input of [workedExample(), makeInput(rect(30, 40), [road(12), neighbour(), neighbour(), neighbour()])]) {
      const r = evaluate(input, SITE);
      const lowOffered = r.designs.some((d) => d.track === 'lowrise' && offered(d));
      for (const d of r.designs.filter((x) => x.track === 'tower' && offered(x))) {
        if (lowOffered) expect(d.highRise || d.extraLarge).toBe(true);
      }
    }
  });
});

describe('input limits', () => {
  const base = (): EngineInput => workedExample();
  it('planned widths up to 60 m are accepted, beyond that refused', () => {
    const ok = base();
    ok.edges[0] = road(12, 'soi', 'Soi 39', 60);
    expect(evaluate(ok, SITE).status).toBe('ok');
    const bad = base();
    bad.edges[0] = road(12, 'soi', 'Soi 39', 60.5);
    expect(evaluate(bad, SITE).problems.map((p) => p.code)).toContain('planned-width-out-of-range');
  });

  it('non-finite numbers are refused cleanly', () => {
    const cases: [Partial<EngineInput>, string][] = [
      [{ floorHeight: Number.NaN }, 'input-out-of-range'],
      [{ roofAllowance: Number.POSITIVE_INFINITY }, 'input-out-of-range'],
      [{ sellableShare: Number.NaN }, 'input-out-of-range'],
    ];
    for (const [over, code] of cases) expect(evaluate(workedExample(over), SITE).problems.map((p) => p.code)).toContain(code);
    const w = base();
    w.edges[0] = road(Number.NaN, 'soi', 'Soi 39');
    expect(evaluate(w, SITE).problems.map((p) => p.code)).toContain('road-width-out-of-range');
    const p = base();
    p.edges[0] = road(12, 'soi', 'Soi 39', Number.POSITIVE_INFINITY);
    expect(evaluate(p, SITE).problems.map((x) => x.code)).toContain('planned-width-out-of-range');
    const wa = base();
    wa.edges[1] = water(Number.NaN);
    expect(evaluate(wa, SITE).problems.map((x) => x.code)).toContain('waterway-width-out-of-range');
  });

  it('only plain decimals parse as numbers', () => {
    expect(parseDecimal('12')).toBe(12);
    expect(parseDecimal(' 12.5 ')).toBe(12.5);
    expect(parseDecimal('.5')).toBe(0.5);
    for (const s of ['0x3', '1e9', 'Infinity', '', ' ', '.', '3,5', '-2', '+2', '12a', '١٢', 'NaN']) expect(parseDecimal(s), s).toBeNull();
  });
});

describe('labels', () => {
  const CODE = /\b(?:Z|B|R|P|N)-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/;
  const THAI_DIGIT = /[๐-๙]/;
  function screenText(r: EngineResult): string[] {
    const out: string[] = [...r.notes.map((n) => n.message)];
    for (const x of r.rules) out.push(x.label, x.required.text, x.valueUsed.text, x.clause);
    for (const t of [r.tracks?.tower, r.tracks?.lowrise]) if (t) out.push(...t.reasons, t.limit?.sentence ?? '');
    for (const d of r.designs) {
      out.push(d.name, d.classLabel, ...d.reasons, ...d.notes, d.limit?.sentence ?? '', d.usable.sentence, d.openSpace.basisLabel, d.heights.roofDeck.label, d.heights.withRoof.label);
      for (const c of d.checklist) out.push(c.label, c.required, c.provided, c.note);
    }
    if (r.bonus) out.push(r.bonus.condition);
    return out;
  }

  it('no rule codes or Thai digits in any sentence or label meant for the screen; road names as passed in', () => {
    const inputs = [
      workedExample({ bonusPct: 10, bonusRoute: 'affordable' }),
      makeInput(rect(40, 40), [road(12, 'r49', 'Sukhumvit Soi 49', 16), neighbour(), water(12), road(8, 'u1', null)], { buildingType: 'office' }),
      twelveCorners(),
    ];
    for (const input of inputs) {
      const r = evaluate(input, SITE);
      for (const s of screenText(r)) {
        expect(s, s).not.toMatch(CODE);
        expect(s, s).not.toMatch(THAI_DIGIT);
      }
    }
    const named = evaluate(inputs[1], SITE);
    expect(named.rules.some((x) => x.valueUsed.text.includes('Sukhumvit Soi 49'))).toBe(true);
    // A road with no name is named by its edge, never by its internal key.
    expect(screenText(named).some((s) => s.includes('u1'))).toBe(false);
    expect(named.rules.some((x) => x.valueUsed.text.includes('the road on edge 4'))).toBe(true);
  });
});

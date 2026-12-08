// The follow-up accuracy pass of 9 Dec (SPEC 15.G as amended, DECISIONS 30 to 34): C on the most floors that
// reach the floor area limit, D defined on its own, B on a small base, and four sentences and rows.

import { describe, expect, it } from 'vitest';
import { MODEL } from '../../rules';
import { evaluate } from '../evaluate';
import { pushDesign } from '../push';
import type { Design, EngineResult } from '../types';
import { makeInput, neighbour, rect, road, SITE } from './kit';
import { caseFromLink, engineInput, EXAMPLE_LINK, SITE_DATA } from './sweep/site';

const design = (r: EngineResult, id: string): Design => {
  const d = r.designs.find((x) => x.id === id);
  if (!d) throw new Error(`no design ${id}`);
  return d;
};
const offered = (d: Design): boolean => d.available && d.valid;
const fromLink = (link: string): EngineResult => evaluate(engineInput(caseFromLink(link)), SITE_DATA);

/** 100 x 120 m on a 20 m road along the 100 m edge (cap 96,000 sq m). */
const large = (): EngineResult => evaluate(makeInput(rect(100, 120), [road(20), neighbour(), neighbour(), neighbour()]), SITE);

describe('the example plot is unchanged where nothing ties', () => {
  it('A, B, C and D keep their figures', () => {
    const r = fromLink(EXAMPLE_LINK);
    const a = design(r, 'A');
    expect([a.floorArea, a.floorsCount, a.height.roofDeck, a.far, a.saleableArea]).toEqual([13320, 21, 67.2, 7.59, 7267]);
    expect(a.checklist.filter((c) => c.pass !== null).every((c) => c.pass)).toBe(true);
    expect(a.checklist.filter((c) => c.pass !== null).length).toBe(9);
    const b = design(r, 'B');
    expect([b.floorArea, b.floorsCount, b.floors[0].area, b.podiumFloors]).toEqual([11560, 17, 680, 0]);
    // C is stopped by open space and the 23 m limit, so no other floor count reaches the same total.
    expect([design(r, 'C').floorArea, design(r, 'C').floorsCount]).toEqual([8589, 7]);
    expect([design(r, 'D').floorArea, design(r, 'D').floorsCount]).toEqual([7364, 7]);
  });
});

describe('C: the most floors that reach the floor area limit, on the smallest plate', () => {
  it('a 100 x 120 m plot gives 7 floors of about 1,429 sq m, not 2 floors on 8,400 sq m', () => {
    const c = design(large(), 'C');
    expect(offered(c)).toBe(true);
    expect(c.floorArea).toBe(9999);
    expect(c.floorsCount).toBe(7);
    // Equal plates, the last trimmed from the road side.
    const areas = c.floors.map((f) => f.area);
    expect(Math.max(...areas.slice(0, 6)) - Math.min(...areas.slice(0, 6))).toBeLessThanOrEqual(1);
    expect(c.groundCoverage).toBeLessThan(1500);
    expect(c.openProvided).toBeGreaterThan(10000);
    expect(c.limit?.sentence).toMatch(/^Reaches the 9,999 sq m low-rise limit in 7 floors, leaving 10,5\d\d sq m of open ground\. Fewer floors would need larger plates and cover more ground\.$/);
    expect(c.checklist.every((row) => row.pass !== false)).toBe(true);
  });

  it('the same rule where rounding leaves the usual fill a few sq m short of the limit', () => {
    // Before: 6 floors of 1,668 sq m showing 9,998 sq m. Smaller plates of 1,667 sq m reach the 9,999 sq m limit.
    const c = design(fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005639887,137369521;-3800,-3018;2378,-2861;3800,3017&e=n!;n!;n!;r!@u3=30^-&t=o&f=3.57&r=0&b=0&br=n&s=65&k=1&fl=1&u=45'), 'C');
    expect([c.floorArea, c.floorsCount]).toEqual([9999, 6]);
  });
});

describe('D: the most floor area that keeps the larger open share, by its own search', () => {
  it('on the example plot D keeps at least 40% of the plot (or 10% more than the rules ask) and never beats C', () => {
    const r = fromLink(EXAMPLE_LINK);
    const c = design(r, 'C');
    const d = design(r, 'D');
    const plot = r.plot!.area;
    expect(d.openProvided).toBeGreaterThanOrEqual(Math.ceil(Math.max(MODEL.openDesignPlotShare * plot, d.openRequired + MODEL.openDesignExtraShare * plot) - 1));
    expect(d.floorArea).toBeLessThanOrEqual(c.floorArea);
    expect(d.openProvided).toBeGreaterThanOrEqual(c.openProvided);
    expect(d.limit?.sentence).toMatch(/keeps [\d,]+ sq m open by choice/);
  });

  it('is not offered when C already keeps that much open, and says so', () => {
    const d = design(large(), 'D');
    expect(d.available).toBe(false);
    expect(d.reasons[0]).toMatch(/^Design C already keeps 10,5\d\d sq m open, at least the 4,800 sq m this design keeps, so it would be the same building as C\.$/);
  });

  it('a plot 10% larger each way never gives D less floor area (was 7,767 -> 7,542)', () => {
    const small = design(fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005639887,137369521;-3800,-3018;2378,-2861;3800,3017&e=n!;n!;n!;r!@u3=30^-&t=o&f=3.57&r=0&b=0&br=n&s=65&k=1&fl=1&u=45'), 'D');
    const big = design(fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005639958,137369815;-4180,-3320;2616,-3147;4180,3319&e=n!;n!;n!;r!@u3=30^-&t=o&f=3.57&r=0&b=0&br=n&s=65&k=1&fl=1&u=45'), 'D');
    expect(offered(small) && offered(big)).toBe(true);
    expect(big.floorArea).toBeGreaterThanOrEqual(small.floorArea);
  });

  it('never has more floor area than C (was 9,999 against 9,986)', () => {
    const r = fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005761221,137317239;5077,-3495;5653,7850;-5077,3494&e=r!@u0=20^-;r!@u1=17.67^-;n!;n!&t=c&f=3.51&r=3&b=0&br=n&s=66&k=1&fl=0&u=60');
    const c = design(r, 'C');
    const d = design(r, 'D');
    expect(c.floorArea).toBe(9999);
    if (d.available) expect(d.floorArea).toBeLessThanOrEqual(c.floorArea);
  });
});

describe('B: a tower on a small base', () => {
  it('on the large plot the base is a block no wider than the rule needs; open ground beats A', () => {
    const r = large();
    const a = design(r, 'A');
    const b = design(r, 'B');
    expect(offered(b)).toBe(true);
    expect(b.podiumFloors).toBe(1);
    expect(b.notes[0]).toMatch(/^A tower on a small base: a one-storey block [\d.]+ m wide joins the tower to the front setback line/);
    // Before: a 7,841 sq m base (A's whole ground plate) under 50 floors of 1,769 sq m.
    expect(b.groundCoverage).toBeLessThan(a.groundCoverage - 1000);
    expect(b.openProvided).toBeGreaterThan(a.openProvided);
    const tower = b.floors.slice(1, -1).map((f) => f.area);
    expect(Math.max(...tower)).toBe(Math.min(...tower));
    expect(b.floors[0].area).toBeGreaterThan(b.floors[1].area);
    expect(b.floorArea).toBe(96000);
    const facade = b.checklist.find((c) => c.label === 'Road-facing line');
    expect(facade?.pass).toBe(true);
    expect(b.checklist.every((c) => c.pass !== false)).toBe(true);
  });

  it('push design still works on all four designs', () => {
    const r = large();
    for (const id of ['A', 'B', 'C']) {
      const pushed = pushDesign(r, id as Design['id'], { floorsDelta: 1, plateScale: 0.9 });
      expect(pushed?.floorsCount).toBe(design(r, id).floorsCount + 1);
    }
    const ex = fromLink(EXAMPLE_LINK);
    expect(pushDesign(ex, 'D', { floorsDelta: -1, plateScale: 1 })?.floorsCount).toBe(design(ex, 'D').floorsCount - 1);
  });
});

describe('sentences and rows', () => {
  it('a refusal names only the rule that leaves no plate', () => {
    // 20 x 80 m with the road on the 20 m edge: the road-facing line rule alone leaves no tower plate.
    const r = evaluate(makeInput(rect(20, 80), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const a = design(r, 'A');
    expect(a.available).toBe(false);
    expect(a.reasons[0]).toBe('The road-facing line rule leaves no floor plate of at least 300 sq m. The face toward the road must be longer than 1/8 of the plate\'s perimeter and within 20 m of the road.');
    expect(a.reasons[0]).not.toMatch(/open space|planted/i);
  });

  it('an allowed track with no design says why', () => {
    const r = evaluate(makeInput(rect(20, 80), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.allowed).toBe(true);
    expect(r.tracks?.tower.reasons[0]).toMatch(/^A tower is allowed here by its frontage and setbacks, but no tower design is offered\. The road-facing line rule leaves no floor plate/);
  });

  it('an allowed tower track whose designs are all too small to be towers says so', () => {
    const r = fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005723895,137401841;12725,1409;-1443,12439;-4724,-524;859,-7414;-3274,-363;-859,7415;-4725,-524&e=n!;n!;n!;n!;n!;n!;r!@u6=11.69^16;n!&t=o&f=4.5&r=1.2&b=0&br=n&s=64&k=0&fl=0&u=45');
    expect(r.tracks?.tower.allowed).toBe(true);
    expect(r.designs.filter((d) => d.track === 'tower').some(offered)).toBe(false);
    expect(r.tracks?.tower.reasons).toEqual([
      'A tower is allowed here by its frontage and setbacks, but no tower design is offered. Under the tower rules each design stays under 23 m and under 10,000 sq m, so it would be a low building, not a tower. See the low-rise designs.',
    ]);
  });

  it('the low-rise floor area row names the zone cap and the low-rise limit, and which applies', () => {
    const big = design(large(), 'C').checklist.find((c) => c.label === 'Floor area');
    expect(big?.required).toBe('≤ 9,999 sq m, the low-rise limit (zone cap 96,000 sq m)');
    const small = design(evaluate(makeInput(rect(30, 40), [road(12), neighbour(), neighbour(), neighbour()]), SITE), 'C').checklist.find((c) => c.label === 'Floor area');
    expect(small?.required).toBe('≤ 9,600 sq m, the zone cap (low-rise limit 9,999 sq m)');
  });

  it('a passing slope row never shows the top above its limit (three road edges; was 61.4 m against 60.1 m)', () => {
    for (const link of [
      '#v=1&d=2026-12-07&g=bkk2556&p=1005719638,137297189;2056,-1831;2649,2056;-2857,2545&e=r!@u0=24^-;n!;r!@u2=12^-;r!@u3=24^-&t=o&f=4.49&r=3&b=0&br=n&s=86&k=0&fl=0&u=200',
      '#v=1&d=2026-12-07&g=bkk2556&p=1005719201,137356176;4010,5539;-2989,2068;-4010,-5538&e=r!@u0=4^-;r!@u1=22.43^-;r!@u2=18^-;n!&t=c&f=3.5&r=3&b=0&br=n&s=86&k=1&fl=0&u=80',
    ]) {
      for (const d of fromLink(link).designs.filter(offered)) {
        const row = d.checklist.find((c) => c.label === 'Height slope');
        const [top, limit] = (row?.provided.match(/\d+\.\d/g) ?? []).map(Number);
        expect(row?.pass).toBe(true);
        expect(top, `${d.id}: ${row?.provided}`).toBeLessThanOrEqual(limit);
      }
    }
  });
});

describe('B on a notched plot is judged on the plate it builds (DECISIONS 60)', () => {
  // The example plot with a notch on its south side. The search chose 15 floors of a 422 sq m plate (6,330 sq m);
  // the clean-up that removes parts narrower than 8 m then left 322 sq m, so B was built at 4,830 sq m while
  // 14 floors of 449 sq m pass every rule.
  const NOTCHED = '#v=1&d=2026-12-07&g=bkk2556&p=1005769560,137364410;-392,3777;-3799,-103;1800,-900;0,-900;-1879,-1025;793,-1375&e=r@main:642=15^16;n;n;n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';

  it('B is 14 floors of 449 sq m, 6,286 sq m, with every check passing', () => {
    const r = fromLink(NOTCHED);
    expect(r.plot?.area).toBe(1488);
    const b = design(r, 'B');
    expect(offered(b)).toBe(true);
    expect([b.floorsCount, b.floors[0].area, b.floorArea, b.podiumFloors, b.openProvided, b.openRequired, b.plantedRequired]).toEqual([14, 449, 6286, 0, 1039, 447, 224]);
    expect(b.floors.every((f) => f.area === 449)).toBe(true);
    expect(b.limit?.short).toBe('Planted ground trims the ground plate');
  });

  it('the planted share is what trims it: counting the fire lane as planted gives the slope-set plate of 539 sq m', () => {
    const r = evaluate(engineInput({ ...caseFromLink(NOTCHED), fireLanePlanted: true }), SITE_DATA);
    const b = design(r, 'B');
    expect([b.floorsCount, b.floors[0].area, b.floorArea]).toEqual([13, 539, 7007]);
    expect(b.limit?.short).toBe('Height slope sets plate and height');
  });
});

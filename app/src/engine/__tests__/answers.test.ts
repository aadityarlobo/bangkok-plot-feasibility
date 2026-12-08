// The owner's and tester's hand-run answers, 8 Dec (DECISIONS 61 onwards).
import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import type { Design, EngineResult } from '../types';
import { makeInput, neighbour, rect, road, SITE } from './kit';
import { caseFromLink, engineInput, EXAMPLE_LINK, SITE_DATA } from './sweep/site';

const T = '&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';
/** 3,162.9 sq m on a 6 m soi: no tower, and D would be the same building as C. */
export const WIDE_PLOT = '#v=1&d=2026-12-07&g=bkk2556&p=1005731200,137364890;5542,415;1298,-2645;-990,-1840;-1827,-778;-2172,833;-1662,1602&e=r@district:7251=6^-;n;n;n;n;n;n' + T;
/** An L-shaped 451.2 sq m plot on an 8 m road. */
export const L_PLOT = '#v=1&d=2026-12-07&g=bkk2556&p=1005751927,137381311;-324,2676;-1073,-281;162,-1278;-842,-78;149,-1107&e=r@basemap:45027=8^-;n;n;n;n;n' + T;

export const fromLink = (link: string): EngineResult => evaluate(engineInput(caseFromLink(link)), SITE_DATA);
const design = (r: EngineResult, id: string): Design => r.designs.find((d) => d.id === id)!;
const offered = (d: Design): boolean => d.available && d.valid;

describe('a second design is offered when only one would be (DECISIONS 61)', () => {
  it('the 6 m soi plot offers C and "Low and wide": 5 floors instead of 7 for the same 9,999 sq m', () => {
    const r = fromLink(WIDE_PLOT);
    expect(r.plot?.area).toBe(3162.9);
    expect(r.designs.filter(offered).map((d) => d.id)).toEqual(['C', 'D']);
    const c = design(r, 'C');
    const d = design(r, 'D');
    expect([c.floorsCount, c.floorArea, c.floors[0].area]).toEqual([7, 9999, 1461]);
    expect(d.name).toBe('Low and wide');
    // 4 x 2,214 + 1,143 = 9,999 sq m on 5 floors: a larger plate, a lower building.
    expect([d.floorsCount, d.floorArea, d.floors.map((f) => f.area)]).toEqual([5, 9999, [2214, 2214, 2214, 2214, 1143]]);
    expect(d.height.roofDeck).toBeLessThan(c.height.roofDeck);
    expect(d.checklist.every((row) => row.pass !== false)).toBe(true);
    expect(d.limit?.short).toBe('Fewest floors for the same area');
    expect(d.limit?.sentence).toMatch(/^The fewest floors that reach design C's 9,999 sq m: 5 floors instead of 7/);
  });

  it('the example plot still offers its own four designs, none of them "Low and wide"', () => {
    const r = fromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005769560,137364410;-392,3777;-3763,-116;335,-2271;343,-1916&e=r@main:642=15^16;n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60');
    expect(r.designs.map((d) => d.name)).toEqual(['Full block', 'Straight tower', 'Low-rise', 'Open low-rise']);
  });
});

describe('low-rise floors may have parts 4 m wide (DECISIONS 62)', () => {
  it('the L-shaped 451.2 sq m plot gets 7 floors, 1,474 sq m, not 2 floors and 594 sq m', () => {
    const r = fromLink(L_PLOT);
    expect(r.plot?.area).toBe(451.2);
    const c = design(r, 'C');
    // 5 x 217 + 213 + 176 = 1,474 sq m; 7 x 3.2 = 22.4 m, under the 23 m low-rise height.
    expect([c.floorsCount, c.floorArea, c.floors.map((f) => f.area)]).toEqual([7, 1474, [217, 217, 217, 217, 217, 213, 176]]);
    expect(c.limit?.short).toBe('Stops below the 23 m low-rise height');
    expect(c.checklist.every((row) => row.pass !== false)).toBe(true);
  });
});

describe('a bonus with no route keeps the result without it (DECISIONS 63)', () => {
  const ex = (pct: 0 | 20, route: 'none' | 'water') => evaluate(engineInput({ ...caseFromLink(EXAMPLE_LINK), bonusPct: pct, bonusRoute: route }), SITE_DATA);
  it('20% with no route gives the result with no bonus: cap 14,028 sq m, A 13,320 sq m on 21 floors', () => {
    const r = ex(20, 'none');
    expect(r.status).toBe('ok');
    expect(r.bonus).toBeNull();
    expect(r.tracks?.tower.cap).toBe(14028);
    const a = design(r, 'A');
    expect([a.floorArea, a.floorsCount, a.height.roofDeck]).toEqual([13320, 21, 67.2]);
    expect(JSON.stringify(r.designs)).toBe(JSON.stringify(ex(0, 'none').designs));
  });
  it('the bonus applies once a route is chosen: cap 14,028 x 1.2 = 16,834 sq m', () => {
    const r = ex(20, 'water');
    expect(r.tracks?.tower.cap).toBe(16834);
    expect(r.bonus?.pct).toBe(20);
  });
});

describe('a bonus that buys a design nothing says so (DECISIONS 64)', () => {
  it('on the example, 20% by water raises the cap to 16,834 sq m but A stays at 13,320: the line names the planted share', () => {
    const r = evaluate(engineInput({ ...caseFromLink(EXAMPLE_LINK), bonusPct: 20, bonusRoute: 'water' }), SITE_DATA);
    const a = design(r, 'A');
    expect([a.floorArea, a.floorsCount]).toEqual([13320, 21]);
    expect(a.notes[0]).toBe('The 20% bonus adds no floor area to this design: it stops at 13,320 sq m, under the 14,028 sq m allowed without the bonus. Rule that stops it: Planted share of open space.');
    expect(design(r, 'D').notes[0]).toMatch(/by choice\.$/);
  });
  it('a design that gains from the bonus has no such line', () => {
    const r = evaluate(makeInput(rect(60, 80), [road(30), neighbour(), neighbour(), neighbour()], { bonusPct: 20, bonusRoute: 'water' }), SITE);
    const a = design(r, 'A');
    // 60 x 80 = 4,800 sq m; without the bonus the cap is 4,800 x 8 = 38,400 sq m.
    expect(a.floorArea).toBeGreaterThan(38400);
    expect(a.notes.some((n) => n.includes('bonus adds no floor area'))).toBe(false);
  });
});

describe('the affordable housing bonus is worded for an office (DECISIONS 65)', () => {
  it('an office on the example with 20% affordable is asked for homes inside the office building', () => {
    const r = evaluate(engineInput({ ...caseFromLink(EXAMPLE_LINK), buildingType: 'office', bonusPct: 20, bonusRoute: 'affordable' }), SITE_DATA);
    // Extra floor area 1,753.6 x 8 x 0.2 = 2,805.76 sq m; / 4 = 701.44, rounded up to 702 sq m.
    expect(r.bonus?.condition).toBe('Set aside at least 702 sq m of this office building as homes for low-income households (extra floor area 2,806 sq m / 4).');
  });
});

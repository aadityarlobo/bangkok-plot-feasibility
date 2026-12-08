// The aim (most floor area or most sellable area), the useful floor depth and the lit cap on the sellable figure
// (SPEC 15.G and 15.H as amended; DECISIONS 53 to 58).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MODEL } from '../../rules';
import { decodeHash, encodeCase } from '../../state/urlHash';
import { resolveEdges } from '../../data/resolve';
import { evaluate } from '../evaluate';
import type { Poly } from '../geom';
import { litArea } from '../sellable';
import type { Design, EngineResult } from '../types';
import { makeInput, neighbour, rect, road, SITE, workedExample } from './kit';
import { caseFromLink, EXAMPLE_LINK, engineInput, OLD_EXAMPLE_LINK, SITE_DATA } from './sweep/site';

const poly = (pts: [number, number][]): Poly => [pts];
const byId = (r: EngineResult, id: string): Design => r.designs.find((d) => d.id === id)!;
const deep = (aim: 'floorArea' | 'sellable', over = {}) => evaluate(makeInput(rect(80, 90), [road(30), neighbour(), neighbour(), neighbour()], { aim, ...over }), SITE);

describe('lit area', () => {
  it('a 20 x 30 m rectangle at 8 m: everything but the 4 x 14 m middle', () => {
    expect(litArea(poly(rect(20, 30)), 8)).toBeCloseTo(600 - 4 * 14, 6);
  });

  it('an L of 20 m arms at 5 m: the inset L plus the square at the inner corner less its quarter circle', () => {
    const L = poly([[0, 0], [40, 0], [40, 20], [20, 20], [20, 40], [0, 40]]);
    const inner = 30 * 10 + 10 * 20 + (25 - (Math.PI * 25) / 4);
    // Round corners are drawn with short segments (under 0.1% of the area, see buffer.test.ts).
    expect(Math.abs(litArea(L, 5) - (1200 - inner))).toBeLessThan(1);
  });

  it('a strip 12 m wide at 8 m is all lit', () => {
    expect(litArea(poly(rect(100, 12)), 8)).toBeCloseTo(1200, 6);
  });
});

describe('the lit cap on the sellable figure', () => {
  it('a deep plate sells no more than its lit area, says how much is too deep, and keeps every other figure', () => {
    const r = deep('floorArea');
    const a = byId(r, 'A');
    expect([a.floorsCount, a.floorArea, a.height.roofDeck]).toEqual([14, 57600, 44.8]);
    expect(a.usable.capCut).toBe(13639);
    expect(a.usable.tooDeep).toBe(24179);
    expect(a.saleableArea).toBe(Math.floor(a.usable.netArea * 0.75) - 13639);
    expect(a.usable.sentence).toContain('less 13,639 sq m more than 8.0 m from an outside wall: 18,761 sq m sellable.');
    expect(a.notes.join(' ')).toContain('24,179 sq m of the flat floors is more than 8.0 m from an outside wall');
    // A plate that is lit through gets no note and the plain share.
    const b = byId(r, 'B');
    expect(b.usable.capCut).toBe(0);
    expect(b.notes.join(' ')).not.toContain('outside wall');
  });

  it('parking floors are exempt: the parking sits on the lowest floors and only the rest is capped', () => {
    const on = byId(deep('floorArea'), 'A');
    const off = byId(deep('floorArea', { countParking: false }), 'A');
    // Same plates; with parking counted the deep ground floors hold parking, so less is cut.
    expect(on.floorArea).toBe(off.floorArea);
    expect(on.usable.capCut).toBeLessThan(off.usable.capCut);
  });

  it('a longer useful depth lifts the cap: at 12 m the deep plot loses less, at 20 m nothing', () => {
    expect(byId(deep('floorArea', { usefulDepth: 12 }), 'A').usable.capCut).toBeLessThan(13639);
    const at20 = byId(deep('floorArea', { usefulDepth: 20 }), 'A');
    expect(at20.usable.capCut).toBe(0);
    expect(at20.saleableArea).toBe(31432);
  });

  it('the office default is 14 m', () => {
    const a = byId(deep('floorArea', { buildingType: 'office' }), 'A');
    expect(a.usable.usefulDepth).toBe(MODEL.usefulDepth.office);
    expect(MODEL.usefulDepth).toEqual({ condo: 8, office: 14 });
  });

  it('a useful depth outside 5 to 20 m is refused', () => {
    expect(evaluate(workedExample({ usefulDepth: 4 }), SITE).problems.map((p) => p.message)).toContain('Useful floor depth must be between 5 and 20 m.');
  });
});

describe('the two aims', () => {
  it('a deep plot (80 x 90 m on a 30 m road): the designs differ, with the numbers', () => {
    const most = deep('floorArea');
    const sell = deep('sellable');
    const row = (d: Design) => [d.floorsCount, d.floorArea, d.height.roofDeck, d.saleableArea];
    expect(row(byId(most, 'A'))).toEqual([14, 57600, 44.8, 18761]);
    expect(row(byId(sell, 'A'))).toEqual([36, 57600, 115.2, 29722]);
    expect(byId(sell, 'A').limit?.sentence).toBe(
      'Chosen for the most sellable area: 29,722 sq m on 36 floors, against 18,761 sq m for the design with the most floor area (57,600 sq m on 14 floors). More of each floor lies within 8.0 m of an outside wall. It reaches the 57,600 sq m limit.',
    );
    // B already sells all it can: the same figure on fewer floors wins.
    expect(row(byId(most, 'B'))).toEqual([48, 57600, 153.6, 31432]);
    expect(row(byId(sell, 'B'))).toEqual([35, 57600, 112, 31432]);
    expect(byId(sell, 'B').limit?.short).toBe('Most sellable area');
    // Every design offered under either aim passes every row of its checklist.
    for (const d of [...most.designs, ...sell.designs].filter((x) => x.available)) expect(d.checklist.every((c) => c.pass !== false)).toBe(true);
  });

  it('a small plot (30 x 40 m on a 12 m road): both aims give the same designs, word for word', () => {
    const input = makeInput(rect(30, 40), [road(12), neighbour(), neighbour(), neighbour()]);
    const most = evaluate({ ...input, aim: 'floorArea' }, SITE);
    const sell = evaluate({ ...input, aim: 'sellable' }, SITE);
    expect(JSON.stringify(sell.designs)).toBe(JSON.stringify(most.designs));
    expect(JSON.stringify(sell.rules)).toBe(JSON.stringify(most.rules));
  });

  it('the example plot under the most floor area: 13,320 sq m, 21 floors, 67.2 m, 9 of 9 (moved 8 Dec, DECISIONS 59)', () => {
    const a = byId(evaluate(engineInput(caseFromLink(EXAMPLE_LINK)), SITE_DATA), 'A');
    const rows = a.checklist.filter((c) => c.pass !== null);
    expect([a.floorArea, a.floorsCount, a.height.roofDeck, rows.filter((c) => c.pass).length, rows.length]).toEqual([13320, 21, 67.2, 9, 9]);
  });

  it('the old example link still opens as the plot it names: 14,997 sq m, 21 floors, 67.2 m, 9 of 9', () => {
    const r = evaluate(engineInput(caseFromLink(OLD_EXAMPLE_LINK)), SITE_DATA);
    expect(r.status).toBe('ok');
    expect(r.plot?.area).toBe(1897.6);
    const a = byId(r, 'A');
    const rows = a.checklist.filter((c) => c.pass !== null);
    expect([a.floorArea, a.floorsCount, a.height.roofDeck, rows.filter((c) => c.pass).length, rows.length]).toEqual([14997, 21, 67.2, 9, 9]);
  });
});

describe('share links', () => {
  it('an old link opens with the default aim and depth, and writes back unchanged', () => {
    const d = decodeHash(EXAMPLE_LINK);
    expect(d?.ok && d.link.settings.aim).toBe('floorArea');
    expect(d?.ok && d.link.settings.usefulDepth).toBe(null);
    const inputs = caseFromLink(EXAMPLE_LINK);
    expect(`#${encodeCase(inputs, resolveEdges(inputs, SITE_DATA), '2026-12-07')}`).toBe(EXAMPLE_LINK);
  });

  it('the aim and the depth travel as optional parts', () => {
    const inputs = { ...caseFromLink(EXAMPLE_LINK), aim: 'sellable' as const, usefulDepth: 9.5 };
    const hash = `#${encodeCase(inputs, resolveEdges(inputs, SITE_DATA), '2026-12-07')}`;
    expect(hash).toBe(`${EXAMPLE_LINK}&a=s&ud=9.5`);
    const back = caseFromLink(hash);
    expect([back.aim, back.usefulDepth]).toEqual(['sellable', 9.5]);
  });

  it('a bad aim or depth is refused like any bad part', () => {
    expect(decodeHash(`${EXAMPLE_LINK}&a=x`)?.ok).toBe(false);
    expect(decodeHash(`${EXAMPLE_LINK}&ud=30`)?.ok).toBe(false);
  });
});

describe('properties', () => {
  const plots = fc.record({ w: fc.integer({ min: 20, max: 90 }), d: fc.integer({ min: 20, max: 100 }), road: fc.constantFrom(12, 20, 30) });

  it('sellable never exceeds floor area, under either aim', () => {
    fc.assert(
      fc.property(plots, fc.constantFrom('floorArea' as const, 'sellable' as const), ({ w, d, road: rw }, aim) => {
        const r = evaluate(makeInput(rect(w, d), [road(rw), neighbour(), neighbour(), neighbour()], { aim }), SITE);
        for (const x of r.designs) expect(x.saleableArea).toBeLessThanOrEqual(x.floorArea);
      }),
      { numRuns: 12 },
    );
  }, 120000);

  it('sellable never rises when the useful depth falls (same designs, most floor area)', () => {
    fc.assert(
      fc.property(plots, fc.integer({ min: 5, max: 19 }), ({ w, d, road: rw }, depth) => {
        const at = (u: number) => evaluate(makeInput(rect(w, d), [road(rw), neighbour(), neighbour(), neighbour()], { usefulDepth: u }), SITE).designs;
        const lo = at(depth);
        const hi = at(depth + 1);
        lo.forEach((x, i) => {
          expect(x.floorArea).toBe(hi[i].floorArea);
          expect(x.saleableArea).toBeLessThanOrEqual(hi[i].saleableArea);
        });
      }),
      { numRuns: 12 },
    );
  }, 120000);
});

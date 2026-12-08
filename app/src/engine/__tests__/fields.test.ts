// Result fields the screen reads (break-test follow-up, item 8): drawn ground, usable area, the bonus,
// attribution on both tracks, the open-space basis and labelled heights.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { frame } from './kit';
import { SITE, TRAPEZOID, makeInput, neighbour, rect, road, workedExample } from './kit';
import { mpolyArea } from '../geom';
import type { LngLatMulti } from '../types';

const area = (m: LngLatMulti, pts: [number, number][]): number => {
  const f = frame(pts);
  return mpolyArea(m.map((p) => p.map((r) => r.map(f.toLocal))));
};

describe('result fields for the screen', () => {
  const r = evaluate(workedExample({ bonusPct: 10, bonusRoute: 'affordable' }), SITE);

  it('open, planted and fire-lane ground per design, matching the shown figures', () => {
    for (const d of r.designs.filter((x) => x.available)) {
      expect(Math.abs(area(d.openPolygons, TRAPEZOID) - d.openProvided), `${d.id} open`).toBeLessThanOrEqual(1);
      expect(Math.abs(area(d.plantedPolygons, TRAPEZOID) - d.plantedProvided), `${d.id} planted`).toBeLessThanOrEqual(1);
      if (d.track === 'tower') expect(d.fireLanePolygons.length, `${d.id} lane`).toBeGreaterThan(0);
      else expect(d.fireLanePolygons).toEqual([]);
    }
    for (const d of r.designs.filter((x) => !x.available)) expect(d.openPolygons).toEqual([]);
  });

  it('usable area: net = floor area minus parking, then the share, with the arithmetic in a sentence', () => {
    for (const d of r.designs.filter((x) => x.available)) {
      expect(d.usable.parkingArea).toBe(d.parkingArea);
      expect(d.usable.netArea).toBe(d.floorArea - d.parkingArea);
      expect(d.usable.share).toBe(0.75);
      expect(d.usable.capCut).toBeGreaterThanOrEqual(0);
      expect(d.usable.sellable).toBe(Math.floor(d.usable.netArea * 0.75) - d.usable.capCut);
      expect(d.saleableArea).toBe(d.usable.sellable);
      expect(d.usable.sentence).toContain(`${d.floorArea.toLocaleString('en-US')} sq m of floor area minus ${d.parkingArea.toLocaleString('en-US')} sq m of parking`);
    }
    const off = evaluate(workedExample({ countParking: false }), SITE).designs[0];
    expect(off.usable.parkingArea).toBe(0);
    expect(off.usable.netArea).toBe(off.floorArea);
    expect(off.usable.sellable).toBe(Math.floor(off.floorArea * 0.75) - off.usable.capCut);
    expect(off.usable.sentence).toMatch(/parking in basements outside it/);
  });

  it('the bonus: percentage, route, extra floor area and the finished condition', () => {
    expect(r.bonus).toEqual({
      pct: 10,
      route: 'affordable',
      extraArea: Math.floor(8.8 * 1598.4) - Math.floor(8 * 1598.4),
      condition: expect.stringMatching(/^Provide at least [\d,]+ sq m of affordable housing/) as unknown as string,
    });
    expect(evaluate(workedExample(), SITE).bonus).toBeNull();
  });

  it('attribution for both tracks, with base and top on every region', () => {
    const by = r.attributionByTrack;
    expect(by?.tower.track).toBe('tower');
    expect(by?.lowrise.track).toBe('lowrise');
    expect(r.attribution).toEqual(by?.tower);
    for (const a of [by?.tower, by?.lowrise]) {
      for (const reg of [...(a?.height ?? []), ...(a?.area ?? [])]) {
        expect(reg.base).toBe(Math.round((reg.level - 1) * 3.2 * 10) / 10);
        expect(reg.top).toBe(Math.round(reg.level * 3.2 * 10) / 10);
      }
    }
    expect((by?.lowrise.height.length ?? 0) + (by?.lowrise.setback.length ?? 0)).toBeGreaterThan(0);
  });

  it('open space: the requirement, what is provided and which rule sets it, with the label the checklist uses', () => {
    for (const d of r.designs.filter((x) => x.available)) {
      expect(d.openSpace.required).toBe(d.openRequired);
      expect(d.openSpace.provided).toBe(d.openProvided);
      const row = d.checklist.find((c) => c.label === 'Open space');
      expect(row?.required).toBe(`≥ ${d.openRequired.toLocaleString('en-US')} sq m (${d.openSpace.basisLabel})`);
    }
    const a = r.designs[0];
    // A on the worked example: 30% of the plot (479.5) is above 4% of its floor area.
    expect(a.openSpace.basis).toBe('plotShare');
    expect(a.openSpace.basisLabel).toBe('30% of the plot area');
    const big = evaluate(makeInput(rect(42, 42), [road(30), neighbour(), neighbour(), neighbour()]), SITE).designs[0];
    expect(big.openSpace.basis).toBe('perFloorArea');
    expect(big.openSpace.basisLabel).toBe('4% of the floor area');
  });

  it('heights with labels', () => {
    const d = r.designs[0];
    expect(d.heights.roofDeck).toEqual({ value: d.height.roofDeck, label: 'Height to the roof deck' });
    expect(d.heights.withRoof).toEqual({ value: d.height.withRoof, label: 'Height with the roof allowance' });
  });
});

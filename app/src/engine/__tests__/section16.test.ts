// SPEC 16 and 15.M: office type, planned road widening, facade rule with B's podium, canal-side plots,
// 2.8 m floor heights, withdrawn and informative rules.

import { describe, expect, it } from 'vitest';
import { RULES } from '../../rules';
import type { EngineSite } from '../../types';
import { evaluate } from '../evaluate';
import type { Design, EngineResult } from '../types';
import { SITE, TRAPEZOID, frame, makeInput, neighbour, rect, road, water, workedExample } from './kit';

const design = (r: EngineResult, id: string): Design => {
  const d = r.designs.find((x) => x.id === id);
  if (!d) throw new Error(`no design ${id}`);
  return d;
};
const allPass = (d: Design): void => {
  for (const row of d.checklist) if (row.pass !== null) expect(row.pass, `${d.id} ${row.label}: ${row.note}`).toBe(true);
};

/** A site whose only station sits at a local offset from the plot corners' mean. */
function siteWithStation(pts: [number, number][], at: [number, number] | null): EngineSite {
  if (!at) return { ...SITE, stations: [] };
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { ...SITE, stations: [{ name: 'Test station', line: null, at: frame(pts).toLngLat([mx + at[0], my + at[1]]) }] };
}

describe('16.1 office', () => {
  // The trapezoid: 1,598.4 sq m, cap 12,787 > 10,000. Nearest plot point to a station straight north of
  // the centre is on the rear edge, 22.2 m from the centre's latitude.
  const office = (width: number, station: [number, number] | null): EngineResult =>
    evaluate(makeInput(TRAPEZOID, [road(width, 'soi', 'Soi'), neighbour(), neighbour(), neighbour()], { buildingType: 'office' }), siteWithStation(TRAPEZOID, station));

  it('over 10,000 sq m on a 12 m road, station far away: allowed, cap 12,787', () => {
    const r = office(12, [0, 2000]);
    expect(r.status).toBe('ok');
    expect(r.tracks?.tower.cap).toBe(12787);
    const row = r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE');
    expect(row?.valueUsed.text).toMatch(/^Met/);
    expect(row?.valueUsed.text).toMatch(/measured to the station point/);
  });

  it('allowed by the road route: the road continuing to another road is a checklist row, assumed, not verified', () => {
    const r = office(12, [0, 2000]);
    const a = design(r, 'A');
    expect(a.floorArea).toBeGreaterThan(10000);
    const row = a.checklist.find((x) => x.ruleId === 'Z-USE-OFFICE' && x.pass === null);
    expect(row?.label).toBe('Road stays 12 m wide to another public road');
    expect(row?.required).toMatch(/12 m wide on one side and 8 m on the other, within 200 m of the plot/);
    expect(row?.provided).toBe('Assumed, not verified');
    expect(r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE')?.valueUsed.text).toMatch(/^Met by the road, assuming .* \(not verified\)/);
    // A low-rise office (under 10,000 sq m) does not need the road route at all.
    expect(design(r, 'C').checklist.some((x) => x.ruleId === 'Z-USE-OFFICE' && x.pass === null)).toBe(false);
  });

  it('allowed by the station route (even with a 12 m road): no road-continuity row', () => {
    const r = office(12, [0, 300 + 22.2]);
    const a = design(r, 'A');
    expect(a.floorArea).toBeGreaterThan(10000);
    expect(a.checklist.filter((x) => x.ruleId === 'Z-USE-OFFICE').map((x) => x.pass)).toEqual([true]);
    expect(r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE')?.valueUsed.text).toMatch(/^Met by the station/);
  });

  it('a condominium has no road-continuity row for its use', () => {
    const a = design(evaluate(workedExample(), SITE), 'A');
    expect(a.checklist.filter((x) => x.ruleId === 'Z-USE-Y10').length).toBe(1);
    expect(a.checklist.some((x) => x.ruleId === 'Z-USE-OFFICE')).toBe(false);
  });

  it('on a 10 m road, station far away: capped at 10,000 sq m with the reason', () => {
    const r = office(10, [0, 2000]);
    expect(r.tracks?.tower.cap).toBe(10000);
    expect(r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE')?.valueUsed.text).toMatch(/Not met: floor area capped at 10,000 sq m/);
    for (const d of r.designs) if (d.available) expect(d.floorArea).toBeLessThanOrEqual(10000);
  });

  it('on a 10 m road, station 300 m away: allowed, measured distance shown', () => {
    const r = office(10, [0, 300 + 22.2]);
    expect(r.tracks?.tower.cap).toBe(12787);
    const row = r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE');
    expect(row?.valueUsed.number).toBe(300);
  });

  it('station at 480 m: allowed and marked close to the limit, check on site', () => {
    const r = office(10, [0, 480 + 22.2]);
    expect(r.tracks?.tower.cap).toBe(12787);
    expect(r.rules.find((x) => x.ruleId === 'Z-USE-OFFICE')?.valueUsed.text).toMatch(/close to the limit, check on site/);
    expect(r.notes.map((n) => n.code)).toContain('station-near-limit');
  });

  it('under 10,000 sq m on a 10 m road far from a station: allowed without condition', () => {
    const pts = rect(30, 35); // 1,050 sq m, cap 8,400
    const r = evaluate(makeInput(pts, [road(10), neighbour(), neighbour(), neighbour()], { buildingType: 'office' }), siteWithStation(pts, [0, 2000]));
    expect(r.tracks?.tower.cap).toBe(8400);
    for (const d of r.designs.filter((x) => x.available)) {
      expect(d.checklist.find((x) => x.ruleId === 'Z-USE-OFFICE')?.pass).toBe(true);
    }
  });

  it('office numbers: 10% of the plot and of the largest floor, 1 space per 60 sq m, no units, lettable area', () => {
    const r = office(12, [0, 2000]);
    expect(r.rules.find((x) => x.ruleId === 'B-OPEN-BKK')?.valueUsed.number).toBe(Math.ceil(0.1 * 1598.4));
    // 4% of the cap (511.5) is still the largest.
    expect(r.rules.find((x) => x.ruleId === 'Z-OSR')?.valueUsed.number).toBe(512);
    const a = design(r, 'A');
    expect(a.units).toBeNull();
    expect(a.saleableWord).toBe('lettable');
    expect(a.parkingSpaces).toBe(Math.ceil(a.floorArea / 60));
    // Parking counted in floor area by default: 30 sq m a space comes off the floor area, and the lettable
    // share applies to what is left (break-test follow-up: net area first, then the share).
    const net = a.floorArea - 30 * a.parkingSpaces;
    expect(a.usable.parkingArea).toBe(30 * a.parkingSpaces);
    expect(a.usable.netArea).toBe(net);
    expect(a.saleableArea).toBe(Math.floor(0.75 * net));
    expect(a.usable.sellable).toBe(a.saleableArea);
    expect(a.usable.sentence).toBe(`${a.floorArea.toLocaleString('en-US')} sq m of floor area minus ${(30 * a.parkingSpaces).toLocaleString('en-US')} sq m of parking (${a.parkingSpaces.toLocaleString('en-US')} spaces at 30 sq m) leaves ${net.toLocaleString('en-US')} sq m; 75% of that is ${Math.floor(0.75 * net).toLocaleString('en-US')} sq m lettable.`);
    allPass(a);
  });
});

describe('16.2 planned road widening', () => {
  it('road 8 m planned 16 m: setbacks grow by 4 m, frontage tests and the slope keep 8 m', () => {
    const pts = rect(40, 45);
    const r = evaluate(makeInput(pts, [road(8, 'soi49', 'Soi 49', 16), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.status).toBe('ok');
    // Existing 8 m < 10 m: no tower.
    expect(r.tracks?.tower.allowed).toBe(false);
    // Low-rise road setback: max(6 - 8/2, 2 all-around above 15 m) + (16 - 8)/2 = 6 m.
    const c = design(r, 'C');
    expect(c.height.roofDeck).toBeGreaterThan(15);
    expect(r.tracks?.lowrise.setbacks[0].distance).toBe(6);
    expect(r.tracks?.tower.setbacks[0].distance).toBe(10);
    expect(r.rules.some((x) => x.ruleId === 'R-PLANNED')).toBe(true);
    // The slope still uses 8 m: at the low-rise setback line (6 m) the limit is 2 x (6 + 8) = 28 m.
    expect(r.tracks?.lowrise.heightAtSetbackLine[0].height).toBe(28);
    allPass(c);
  });

  it('road 12 m planned 16 m: tower setback 8 m and the fire lane measured from the planned line', () => {
    const r = evaluate(makeInput(rect(40, 45), [road(12, 'soi39', 'Soi 39', 16), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.allowed).toBe(true);
    expect(r.tracks?.tower.setbacks.map((s) => s.distance)).toEqual([8, 6, 6, 6]);
    const a = design(r, 'A');
    expect(a.checklist.find((x) => x.ruleId === 'B-FIRE')?.pass).toBe(true);
    allPass(a);
    expect(r.notes.map((n) => n.code)).toContain('planned-road');
  });
});

describe('16.3 facade rule for every design; B on a podium', () => {
  it('every design on the worked example has a pass/fail road-facing row, with no "scope not verified" wording', () => {
    const r = evaluate(workedExample(), SITE);
    for (const d of r.designs.filter((x) => x.available)) {
      const row = d.checklist.find((x) => x.ruleId === 'B-FACADE');
      expect(row?.pass).toBe(true);
    }
    expect(JSON.stringify(r)).not.toMatch(/scope not verified/i);
  });

  it('a deep plot: B stands on a one-storey podium reaching the setback line, and passes', () => {
    // 60 x 70 m on a 12 m road (cap 30,000), lane counted as planted so the planted share does not decide B.
    // B's constant plate at the level that reaches the cap (level 34) starts about 47 m back, so only
    // a podium brings the road-facing line within 20 m. (On a deep, narrow plot the 1/8 length condition
    // limits the podium too, and B falls back to a lower tower without one.)
    const r = evaluate(makeInput(rect(60, 70), [road(12), neighbour(), neighbour(), neighbour()], { fireLanePlanted: true }), SITE);
    expect(design(r, 'B').floorsCount).toBeGreaterThan(2 * design(r, 'A').floorsCount);
    const b = design(r, 'B');
    expect(b.available && b.valid).toBe(true);
    expect(b.podiumFloors).toBe(1);
    expect(b.floors[0].area).toBeGreaterThan(b.floors[1].area);
    const row = b.checklist.find((x) => x.ruleId === 'B-FACADE');
    expect(row?.pass).toBe(true);
    // Since 9 Dec the base is no wider than the road-facing line rule needs: a tower on a small base.
    expect(b.notes.join(' ')).toMatch(/^A tower on a small base/);
    expect(b.groundCoverage).toBeLessThan(design(r, 'A').groundCoverage);
    allPass(b);
  });
});

describe('16.4 to 16.8 and 15.M extras', () => {
  it('the dwelling-below-ground rule is listed for information on the tower track, and changes no number', () => {
    expect(Object.keys(RULES)).toContain('B-BASEMENT');
    const r = evaluate(workedExample(), SITE);
    const row = r.rules.find((x) => x.ruleId === 'B-BASEMENT');
    expect(row).toMatchObject({ track: 'tower', informative: true, binding: false, verification: 'legal text' });
    expect(row?.thai).toMatch(/ห้ามใช้เป็นที่อยู่อาศัย/);
    // Listed even where the tower track is refused, with the other tower rules.
    const narrow = evaluate(makeInput(TRAPEZOID, [road(8), neighbour(), neighbour(), neighbour()]), SITE);
    expect(narrow.rules.find((x) => x.ruleId === 'B-BASEMENT')?.informative).toBe(true);
  });

  it('parking counted in floor area by default, labelled as our reading', () => {
    const r = evaluate(workedExample(), SITE);
    const row = design(r, 'A').checklist.find((x) => x.ruleId === 'P-PARK');
    expect(row?.note).toMatch(/our reading, no ruling found/);
  });

  it('informative rows: no area height limit found (with places searched), 2005 retail ordinance, hotels and retail', () => {
    const d = design(evaluate(workedExample(), SITE), 'A');
    const ids = d.checklist.filter((x) => x.pass === null).map((x) => x.ruleId);
    expect(ids).toEqual(expect.arrayContaining(['N-AREA-HEIGHT', 'N-RETAIL-2005', 'N-NOT-MODELLED']));
    expect(d.checklist.find((x) => x.ruleId === 'N-AREA-HEIGHT')?.provided).toMatch(/Searched/);
  });

  it('canal-side plot: the tower keeps the planted strip and the lane (12 m), low-rise keeps 6 m', () => {
    const r = evaluate(makeInput(rect(40, 50), [road(12), neighbour(), water(20), neighbour()]), SITE);
    expect(r.tracks?.tower.setbacks[2].distance).toBe(12);
    expect(r.tracks?.lowrise.setbacks[2].distance).toBe(6);
    for (const d of r.designs.filter((x) => x.available)) allPass(d);
    const lanePlanted = evaluate(makeInput(rect(40, 50), [road(12), neighbour(), water(20), neighbour()], { fireLanePlanted: true }), SITE);
    expect(lanePlanted.tracks?.tower.setbacks[2].distance).toBe(6);
  });

  it('2.8 m floors: a low-rise of 3 or more storeys keeps 3 m from neighbours', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(12), neighbour(), neighbour(), neighbour()], { floorHeight: 2.8 }), SITE);
    const c = design(r, 'C');
    expect(c.floorsCount).toBeGreaterThanOrEqual(3);
    expect(r.tracks?.lowrise.setbacks.slice(1).map((s) => s.distance)).toEqual([3, 3, 3]);
  });
});

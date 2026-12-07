import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DEFAULT_INPUTS, type CaseInputs, type LngLat, type RoadFeature, type SiteData } from '../types';
import { makeProjection } from '../data/geo';
import { resolveEdges } from '../data/resolve';
import { decodeHash, encodeCase, inputsFromLink } from './urlHash';
import { cornersFrom } from './plotEdits';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y]);
const road = (id: string, width: number | null): RoadFeature => ({
  id, name: id, width, surface: null, layer: 'district', register: true, lines: [[ll(-300, 0), ll(300, 0)]],
});
const siteWith = (width: number | null): SiteData => ({
  zone: { code: 'ย.10-4', far: 8, osr: 4, polygons: [] }, neighbours: [], roads: [road('district:1', width)], buildings: [], stations: [],
});
const site = siteWith(12);
const plot = cornersFrom([ll(8, 8), ll(48, 8), ll(48, 48), ll(8, 48)]);

function roundTrip(inputs: CaseInputs, from: SiteData, to: SiteData): CaseInputs {
  const hash = encodeCase(inputs, resolveEdges(inputs, from), '2026-12-07');
  const decoded = decodeHash(`#${hash}`);
  if (!decoded?.ok) throw new Error('decode failed');
  return inputsFromLink(decoded.link, to);
}

describe('link encoding', () => {
  it('round-trips the outline to 1 cm and the resolved edges', () => {
    const inputs: CaseInputs = {
      ...DEFAULT_INPUTS,
      plot,
      edges: { [plot[2].id]: { kind: 'waterway', touched: true, waterWidth: 9.5 }, [plot[3].id]: { kind: 'road', touched: true, roadKey: `user:${plot[3].id}` } },
      roadWidths: { [`user:${plot[3].id}`]: 6 },
      floorHeight: 3.5,
      bonusPct: 10,
      bonusRoute: 'green',
    };
    const back = roundTrip(inputs, site, site);
    back.plot.forEach((c, i) => {
      expect(c.at[0]).toBeCloseTo(plot[i].at[0], 7);
      expect(c.at[1]).toBeCloseTo(plot[i].at[1], 7);
    });
    const before = resolveEdges(inputs, site).map((d) => [d.kind, d.width, d.widthSource]);
    const after = resolveEdges(back, site).map((d) => [d.kind, d.width, d.widthSource]);
    expect(after).toEqual(before);
    expect(back).toMatchObject({ floorHeight: 3.5, bonusPct: 10, bonusRoute: 'green' });
  });

  it('keeps the link width when the register later changes', () => {
    const back = roundTrip({ ...DEFAULT_INPUTS, plot }, site, siteWith(10));
    const d = resolveEdges(back, siteWith(10))[0];
    expect(d).toMatchObject({ kind: 'road', width: 12, widthSource: 'user' });
  });

  it('keeps an auto road edge a road when the road data later disappears', () => {
    const empty: SiteData = { ...site, roads: [] };
    const back = roundTrip({ ...DEFAULT_INPUTS, plot }, site, empty);
    expect(resolveEdges(back, empty)[0]).toMatchObject({ kind: 'road', width: 12 });
  });

  it('round-trips any valid settings', () => {
    fc.assert(
      fc.property(
        fc.record({
          floorHeight: fc.integer({ min: 28, max: 45 }).map((n) => n / 10),
          roofAllowance: fc.integer({ min: 0, max: 60 }).map((n) => n / 10),
          sellableShare: fc.integer({ min: 50, max: 90 }).map((n) => n / 100),
          avgUnit: fc.integer({ min: 25, max: 200 }),
          bonusPct: fc.constantFrom(0 as const, 5 as const, 10 as const, 15 as const, 20 as const),
          countParking: fc.boolean(),
          fireLanePlanted: fc.boolean(),
        }),
        (s) => {
          const back = roundTrip({ ...DEFAULT_INPUTS, ...s, plot }, site, site);
          expect(back).toMatchObject(s);
        },
      ),
    );
  });
});

describe('planned widths in links', () => {
  it('keeps a cleared planned width', () => {
    const named: SiteData = { ...site, roads: [{ ...road('main:5', 18.4), name: 'ถนนสุขุมวิท 39' }] };
    const back = roundTrip({ ...DEFAULT_INPUTS, plot, plannedWidths: { 'main:5': 0 } }, named, named);
    expect(resolveEdges(back, named)[0].plannedWidth).toBeNull();
    const plain = roundTrip({ ...DEFAULT_INPUTS, plot }, named, named);
    expect(resolveEdges(plain, named)[0].plannedWidth).toBe(16);
  });
});

describe('bad links', () => {
  it('treats an empty hash as no link', () => {
    expect(decodeHash('')).toBeNull();
  });

  it('refuses an old format, another plan and damaged values with a sentence', () => {
    for (const h of ['#v=0&g=bkk2556', '#v=1&g=bkk2570', '#v=1&g=bkk2556&t=c&f=9&r=1&b=0&br=n&s=75&k=1&fl=0&u=60', '#v=1&g=bkk2556&p=1,2;x&e=n&t=c&f=3&r=1&b=0&br=n&s=75&k=1&fl=0&u=60', '#garbage']) {
      const r = decodeHash(h);
      expect(r?.ok).toBe(false);
      if (r && !r.ok) expect(r.reason).toMatch(/map starts empty\.$/);
    }
  });

  it('survives random strings without throwing', () => {
    fc.assert(fc.property(fc.string(), (s) => {
      expect(() => decodeHash(s)).not.toThrow();
    }));
  });
});

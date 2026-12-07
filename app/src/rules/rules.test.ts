// The rule table: complete rows, every legal number in the table and none in the engine source.

import { describe, expect, it } from 'vitest';
import { BUILDING_TYPES, RULES, ZONE_Y10_4 } from './index';
import type { RuleEntry } from './index';

const engineSources = import.meta.glob<string>('../engine/**/*.ts', { query: '?raw', import: 'default', eager: true });
const productionSources = Object.entries(engineSources).filter(([path]) => !path.includes('__tests__') && !path.endsWith('.test.ts'));

/** Source with comments and string contents removed, so only code remains. */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
}

describe('rule table', () => {
  const rows = Object.entries(RULES) as [string, RuleEntry][];

  it('every row is complete and keyed by its own id', () => {
    for (const [key, r] of rows) {
      expect(r.id).toBe(key);
      expect(['setback', 'height', 'area', 'open', 'use', 'frontage', 'parking']).toContain(r.family);
      expect(r.label.length).toBeGreaterThan(3);
      expect(r.statement.length).toBeGreaterThan(10);
      expect(r.source.document.length).toBeGreaterThan(3);
      expect(r.source.clause.length).toBeGreaterThan(1);
      expect(r.source.english.length).toBeGreaterThan(3);
      expect(r.source.url).toMatch(/^https?:\/\//);
      expect(['legal text', 'legal text, two sources', 'secondary copy', 'not verified']).toContain(r.verification);
      for (const v of Object.values(r.params)) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('the basement rule is back in the table: MR 33 clause 7, both paragraphs, for information (restored 8 Dec)', () => {
    const r = RULES['B-BASEMENT'];
    expect(r.source.document).toBe(RULES['B-FIRE'].source.document);
    expect(r.source.url).toBe(RULES['B-FIRE'].source.url);
    expect(r.source.clause).toMatch(/clause 7/);
    expect(r.source.thai).toBe('พื้นของอาคารที่ต่ำกว่าระดับพื้นดินตามวรรคหนึ่ง ห้ามใช้เป็นที่อยู่อาศัย');
    expect(r.verification).toBe('legal text');
    expect(r.statement).toMatch(/ventilation and waste-water/);
    expect(r.statement).toMatch(/may not be used as dwellings/);
  });

  it('the office road route carries both conditions of plan clause 36(2)', () => {
    const r = RULES['Z-USE-OFFICE'];
    expect(r.statement).toMatch(/at least 12 m wide all the way to where it joins another public road/);
    expect(r.statement).toMatch(/12 m wide on one side and 8 m on the other/);
    expect(r.statement).toMatch(/within 200 m/);
    expect(r.params).toMatchObject({ joinRoadWidth: 12, joinRoadOtherSide: 8, joinReach: 200 });
  });

  it('user-visible text in the table has no em dash', () => {
    for (const [, r] of rows) for (const s of [r.label, r.statement, r.source.english]) expect(s).not.toMatch(/—/);
  });

  it('numbers matched in two sources are marked so; the MR 33 to BKK numbers checked in check 5', () => {
    for (const id of ['B-HR', 'B-XL', 'B-FRONT', 'B-FIRE', 'B-HR-SB', 'B-FAR10', 'B-OPEN-HR', 'B-OPEN-BKK', 'B-OPEN-55', 'B-SB-ROAD', 'B-HEIGHT', 'B-HEIGHT-2', 'B-SIDE-55', 'B-SIDE-BKK', 'B-AROUND', 'B-FACADE']) {
      expect(RULES[id as keyof typeof RULES].verification, id).toBe('legal text, two sources');
    }
  });

  it('zone and building-type numbers are data', () => {
    expect(ZONE_Y10_4).toMatchObject({ far: 8, osr: 0.04, plantedShare: 0.5, bonusCeiling: 0.2 });
    expect(BUILDING_TYPES.condo.params.openPlotShareBangkok).toBe(0.3);
    expect(BUILDING_TYPES.office.params.openPlotShareBangkok).toBe(0.1);
    expect(BUILDING_TYPES.office.params.parkingAreaPerSpace).toBe(60);
    expect(BUILDING_TYPES.office.sizeCondition?.areaThreshold).toBe(10000);
  });

  it('every rule id the engine names exists in the table', () => {
    const ids = new Set<string>();
    for (const [, src] of productionSources) for (const m of src.matchAll(/'((?:[ZBRPN])-[A-Z0-9-]+)'/g)) ids.add(m[1]);
    expect(ids.size).toBeGreaterThan(10);
    for (const id of ids) expect(Object.keys(RULES), id).toContain(id);
  });
});

describe('no legal number written in the engine', () => {
  const forbidden = ['23', '10000', '10_000', '30000', '30_000', '0.3', '0.04', '0.1', '12', '18', '120', '60', '1600', '9.6'];

  it('the engine source has its files', () => {
    expect(productionSources.length).toBeGreaterThan(10);
  });

  it('the check finds a literal in code and ignores it in comments, strings and exponents', () => {
    const re = /(?<![\w.])(?<!e-)23(?![\w.])/;
    expect(re.test(codeOnly('const h = 23;'))).toBe(true);
    expect(re.test(codeOnly('const h = x; // 23 m'))).toBe(false);
    expect(re.test(codeOnly("const s = 'at 23 m';"))).toBe(false);
    expect(re.test(codeOnly('const e = 1e-23;'))).toBe(false);
  });

  for (const lit of forbidden) {
    it(`no bare ${lit} outside comments and strings`, () => {
      // Exponents such as 1e-12 are tolerances, not legal numbers.
      const re = new RegExp(`(?<![\\w.])(?<!e-)${lit.replace('.', '\\.')}(?![\\w.])`);
      for (const [path, src] of productionSources) expect(re.test(codeOnly(src)), `${path} contains ${lit}`).toBe(false);
    });
  }
});

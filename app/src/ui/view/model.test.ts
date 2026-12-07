import { describe, expect, it } from 'vitest';
import type { CheckRow, Design, RuleRow, TrackResult } from '../../engine';
import { bonusCondition, capLeft, compareRows, designLine, floorTable, groupRules, headlineView, isVerified, limitSentence, passCount } from './model';

const check = (pass: boolean | null, label = 'Row'): CheckRow => ({ ruleId: 'X', label, required: 'r', provided: 'p', pass, note: '' });

const design = (over: Partial<Design> = {}): Design => ({
  id: 'A',
  name: 'Full block',
  track: 'tower',
  available: true,
  valid: true,
  reasons: [],
  pushed: null,
  floors: [
    { level: 1, base: 0, top: 3.2, polygons: [], area: 800, runningTotal: 800 },
    { level: 2, base: 3.2, top: 6.4, polygons: [], area: 799, runningTotal: 1599 },
  ],
  floorsCount: 2,
  floorArea: 1599,
  far: 0.84,
  height: { roofDeck: 6.4, withRoof: 7.6 },
  highRise: false,
  extraLarge: false,
  classLabel: 'Not high-rise',
  groundCoverage: 800,
  openRequired: 570,
  openProvided: 1098,
  plantedRequired: 285,
  plantedProvided: 300,
  fireLane: null,
  units: 13,
  parkingSpaces: 14,
  parkingArea: 420,
  saleableArea: 1199,
  saleableWord: 'sellable',
  podiumFloors: 0,
  limit: 'cap',
  checklist: [check(true), check(true), check(null)],
  notes: [],
  ...over,
});

const track = (over: Partial<TrackResult> = {}): TrackResult => ({
  id: 'tower',
  allowed: true,
  reasons: [],
  setbacks: [],
  setbacksForHeight: null,
  footprint: [],
  footprintArea: 999,
  footprintPieces: 1,
  slices: [],
  groundPlate: null,
  groundPlateArea: null,
  cap: 15181,
  capLevel: null,
  heightMode: 'single',
  heightAtSetbackLine: [],
  binding: ['B-HR-SB', 'Z-FAR'],
  ...over,
});

describe('passCount', () => {
  it('counts pass/fail rows only', () => {
    expect(passCount([check(true), check(false), check(null)])).toEqual({ pass: 1, total: 2, allPass: false, text: '1 of 2 checks pass' });
    expect(passCount([check(true), check(null)]).allPass).toBe(true);
  });
});

describe('limitSentence', () => {
  it('names the cap with both figures', () => {
    expect(limitSentence(design({ floorArea: 14997 }), track())).toBe('Limited by the floor area cap: 14,997 sq m of the 15,181 sq m allowed.');
  });

  it('names the slope on the tower track with the floor area left unused', () => {
    expect(limitSentence(design({ limit: 'height', floorArea: 13504 }), track())).toBe('Limited by the height slope: 1,677 sq m of the allowed floor area cannot be used.');
  });

  it('on the low-rise track names both height limits, since the engine does not say which binds', () => {
    expect(limitSentence(design({ track: 'lowrise', limit: 'height', floorArea: 9296 }), track({ id: 'lowrise', cap: 9999 }))).toMatch(/^Limited by height: a low-rise building stays under 23 m and under the height slope, so 703 sq m/);
  });

  it('says what a push breaks, and the reason for a design that does not fit', () => {
    expect(limitSentence(design({ pushed: { floorsDelta: 3, plateScale: 1 }, checklist: [check(false, 'Floor area'), check(false, 'Height slope'), check(true)] }), track())).toBe(
      'Pushed past the rules: fails floor area, height slope.',
    );
    expect(limitSentence(design({ pushed: { floorsDelta: -1, plateScale: 1 } }), track())).toBe('Pushed: 2 of 2 checks pass.');
    expect(limitSentence(design({ available: false, reasons: ['Not allowed: too narrow.'] }), track())).toBe('Not allowed: too narrow.');
  });

  it('uses the engine note for designs with no single stop', () => {
    expect(limitSentence(design({ limit: null, notes: ['Every plate of C inset by 1.4 m.'] }), track())).toBe('Every plate of C inset by 1.4 m.');
  });
});

describe('capLeft', () => {
  it('never goes below zero', () => {
    expect(capLeft(track({ cap: 100 }), design({ floorArea: 120 }))).toBe(0);
  });
});

describe('headline, cards and tables', () => {
  it('formats the headline from the engine figures', () => {
    const h = headlineView(design(), track());
    expect(h.title).toBe('A. Full block');
    expect(h.figures.map((f) => f.value)).toEqual(['1,599 sq m', '2', '6.4 m', '0.84', '1,199 sq m']);
    expect(h.figures[4].label).toBe('Sellable');
  });

  it('floor table total is the design total', () => {
    const t = floorTable(design());
    expect(t.rows.map((r) => r.running)).toEqual(['800', '1,599']);
    expect(t.total).toBe('1,599');
  });

  it('design line prefers the engine note', () => {
    expect(designLine(design({ notes: ['Trimmed 7.6 m from the rear.'] }))).toBe('Trimmed 7.6 m from the rear.');
    expect(designLine(design())).toBe('Reaches the floor area cap.');
  });

  it('compare rows show both designs', () => {
    const rows = compareRows(design(), design({ id: 'C', track: 'lowrise', units: null }));
    expect(rows.find((r) => r.label === 'Track')).toEqual({ label: 'Track', a: 'Tower', b: 'Low-rise' });
    expect(rows.find((r) => r.label === 'Units')?.b).toBe('Not applicable');
  });
});

describe('rules', () => {
  const row = (family: RuleRow['family'], binding = false): RuleRow => ({
    ruleId: 'Z-FAR',
    family,
    label: family,
    track: null,
    required: { text: 'r', number: null, unit: null },
    valueUsed: { text: 'v', number: null, unit: null },
    binding,
    document: 'd',
    clause: 'c',
    thai: null,
    english: 'e',
    url: 'https://example.org',
    verification: 'legal text',
    informative: false,
  });

  it('groups by family in a fixed order and marks binding groups', () => {
    const g = groupRules([row('parking'), row('area', true), row('setback'), row('area')]);
    expect(g.map((x) => x.family)).toEqual(['setback', 'area', 'parking']);
    expect(g[1]).toMatchObject({ rows: [expect.anything(), expect.anything()], binding: true });
  });

  it('marks secondary copies and unverified rows', () => {
    expect(isVerified('legal text')).toBe(true);
    expect(isVerified('legal text, two sources')).toBe(true);
    expect(isVerified('secondary copy')).toBe(false);
    expect(isVerified('not verified')).toBe(false);
  });
});

describe('bonusCondition', () => {
  it('reads the Z-BONUS checklist row', () => {
    expect(bonusCondition(null)).toBeNull();
    const d = design({ checklist: [{ ruleId: 'Z-BONUS', label: 'Bonus condition', required: 'Provide at least 380 sq m of affordable housing.', provided: 'Not checked', pass: null, note: '' }] });
    expect(bonusCondition({ designs: [d] } as never)).toBe('Provide at least 380 sq m of affordable housing.');
  });
});

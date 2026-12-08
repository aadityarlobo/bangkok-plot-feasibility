import { describe, expect, it } from 'vitest';
import type { CheckRow, Design, Limit, Problem, RuleRow, TrackResult } from '../../engine';
import { keepUnits, shortTop, bonusCondition, capLeft, cardGroups, checklistView, compareRows, compareSentence, designLine, firstProblem, fixArticles, floorTable, groupRules, headlineView, isVerified, limitSentence, passCount, plainText, rulesForTrack, trackRefusal } from './model';

const sp = (t: string | null): string | null => (t === null ? null : t.replace(/ /g, ' '));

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
  limit: null,
  limitKind: null,
  plantedPolygons: [],
  openPolygons: [],
  fireLanePolygons: [],
  usable: { parkingArea: 420, netArea: 1179, share: 0.75, sellable: 884, word: 'sellable', sentence: '1,599 sq m less 420 sq m of parking, 75% sellable: 884 sq m.', usefulDepth: 8, tooDeep: 0, capCut: 0 },
  openSpace: { required: 570, provided: 1098, basis: 'plotShare', ruleId: 'B-OPEN-BKK', basisLabel: '30% of the plot area' },
  heights: { roofDeck: { value: 6.4, label: 'to the roof deck' }, withRoof: { value: 7.6, label: 'with the 1.2 m roof allowance' } },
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
  limit: null,
  governingRoadKey: null,
  ...over,
});

describe('passCount', () => {
  it('counts pass/fail rows only', () => {
    expect(passCount([check(true), check(false), check(null)])).toEqual({ pass: 1, total: 2, allPass: false, text: '1 of 2 checks pass', short: '1/2' });
    expect(passCount([check(true), check(null)]).allPass).toBe(true);
  });
});

describe('limitSentence', () => {
  const limit = (kind: Limit['kind'], sentence: string): Limit => ({ kind, ruleId: 'Z-FAR', sentence, short: 's', unusedArea: 0 });

  it('uses the engine sentence for what stops the design', () => {
    expect(sp(limitSentence(design({ limit: limit('cap', 'Limited by the floor area cap: 14,997 sq m of the 15,181 sq m allowed.') }), track()))).toBe(
      'Limited by the floor area cap: 14,997 sq m of the 15,181 sq m allowed.',
    );
  });

  it('never shows an internal rule code, even inside an engine sentence', () => {
    expect(sp(limitSentence(design({ limit: limit('slope', 'Stopped by B-HR-SB at 40 m.') }), track()))).not.toMatch(/B-HR-SB/);
  });

  it('says what a push breaks, and the reason for a design that does not fit', () => {
    expect(sp(limitSentence(design({ pushed: { floorsDelta: 3, plateScale: 1 }, checklist: [check(false, 'Floor area'), check(false, 'Height slope'), check(true)] }), track()))).toBe(
      'Pushed past the rules: fails floor area, height slope.',
    );
    expect(sp(limitSentence(design({ pushed: { floorsDelta: -1, plateScale: 1 } }), track()))).toBe('Pushed: 2 of 2 checks pass.');
    expect(sp(limitSentence(design({ available: false, reasons: ['Not allowed: too narrow.'] }), track()))).toBe('Not allowed: too narrow.');
  });

  it('falls back to the engine note, never a screen-made limit, when the engine sends no limit', () => {
    expect(sp(limitSentence(design({ limit: null, floorArea: 15181 }), track()))).not.toMatch(/cap/);
    expect(sp(limitSentence(design({ limit: null, notes: ['Every plate of C inset by 1.4 m.'] }), track()))).toBe('Every plate of C inset by 1.4 m.');
  });
});

describe('plain words', () => {
  it('fixes the article before numbers read with a vowel', () => {
    expect(fixArticles('on a 8 m road')).toBe('on an 8 m road');
    expect(fixArticles('a 11.5 m road, a 18 m road, a 80 m line')).toBe('an 11.5 m road, an 18 m road, an 80 m line');
    expect(fixArticles('a 10 m road, a 110 m line, A 8 m road')).toBe('a 10 m road, a 110 m line, An 8 m road');
  });

  it('replaces rule codes with rule names', () => {
    const t = plainText('Largest of: Z-OSR 600 sq m, B-OPEN-BKK 570 sq m');
    expect(t).not.toMatch(/Z-OSR|B-OPEN-BKK/);
  });
});

describe('problems', () => {
  const p = (code: Problem['code'], message = code): Problem => ({ code, message });
  it('shows one error, outside the zone first', () => {
    expect(firstProblem([p('no-road-edge'), p('self-crossing'), p('outside-zone')])?.code).toBe('outside-zone');
    expect(firstProblem([p('road-width-missing'), p('self-crossing')])?.code).toBe('self-crossing');
    expect(firstProblem([])).toBeNull();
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
    expect(h.figures.map((f) => f.value)).toEqual(['1,599 sq m', '2', '6.4 m', '0.84', '1,199 sq m', '2/2']);
    expect(h.figures[2].sub).toBe('7.6 m with roof');
    expect(h.figures[4].label).toBe('Sellable');
  });

  it('floor table total is the design total', () => {
    const t = floorTable(design());
    expect(t.rows.map((r) => r.running)).toEqual(['800', '1,599']);
    expect(t.total).toBe('1,599');
  });

  it('design line is the engine short limit, else the engine note', () => {
    expect(sp(designLine(design({ notes: ['Trimmed 7.6 m from the rear.'] })))).toBe('Trimmed 7.6 m from the rear.');
    expect(sp(designLine(design({ limit: { kind: 'lowriseCeiling', ruleId: 'B-XL', sentence: 's', short: 'Reaches the 9,999 sq m low-rise limit', unusedArea: 0 } })))).toBe('Reaches the 9,999 sq m low-rise limit');
  });

  it('compare rows show both designs', () => {
    const rows = compareRows(design(), design({ id: 'C', track: 'lowrise', units: null }));
    expect(rows.find((r) => r.label === 'Track')).toEqual({ label: 'Track', a: 'Tower', b: 'Low-rise', diff: 'Different', better: null });
    expect(rows.find((r) => r.label === 'Units')).toMatchObject({ b: '-', diff: 'Not comparable', better: null });
    expect(rows.find((r) => r.label === 'Floor area, sq m')).toEqual({ label: 'Floor area, sq m', a: '1,599', b: '1,599', diff: 'Same', better: null });
    expect(rows.find((r) => r.label === 'Checks')).toMatchObject({ a: '2/2', diff: 'Both pass', better: null });
  });

  it('compare rows carry a signed difference with its unit, and mark only plainly better figures', () => {
    const a = design({ floorArea: 14997, floorsCount: 21, height: { roofDeck: 67.2, withRoof: 68.4 }, saleableArea: 8187, plantedProvided: 300, far: 7.9 });
    const c = design({ id: 'C', floorArea: 9296, floorsCount: 7, height: { roofDeck: 22.4, withRoof: 23.6 }, saleableArea: 5082, plantedProvided: 570, far: 4.89, checklist: [check(true), check(false)] });
    const rows = compareRows(a, c);
    const by = (l: string) => rows.find((r) => r.label === l);
    expect(by('Floor area, sq m')).toMatchObject({ diff: '+5,701 sq m', better: 'a' });
    expect(by('Floors')).toMatchObject({ diff: '+14', better: null });
    expect(by('Height, m')).toMatchObject({ diff: '+44.8 m', better: null });
    expect(by('Planted ground, sq m')).toMatchObject({ diff: '−270 sq m', better: null });
    expect(by('Sellable, sq m')).toMatchObject({ diff: '+3,105 sq m', better: 'a' });
    expect(by('Floor area ratio')).toMatchObject({ diff: '+3.01', better: 'a' });
    expect(by('Checks')).toMatchObject({ diff: 'A fails fewer', better: 'a' });
    expect(sp(compareSentence(a, c))).toBe('A gives 5,701 sq m more floor area than C, with 14 more floors and 270 sq m less planted ground.');
    expect(sp(compareSentence(c, a))).toBe('C gives 5,701 sq m less floor area than A, with 14 fewer floors and 270 sq m more planted ground.');
    expect(sp(compareSentence(design(), design({ id: 'B', floorsCount: 1 })))).toBe('A and B give the same floor area, with 1 more floor and the same planted ground.');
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
    expect(sp(bonusCondition(null))).toBeNull();
    const d = design({ checklist: [{ ruleId: 'Z-BONUS', label: 'Bonus condition', required: 'Provide at least 380 sq m of affordable housing.', provided: 'Not checked', pass: null, note: '' }] });
    expect(sp(bonusCondition({ designs: [d] } as never))).toBe('Provide at least 380 sq m of affordable housing.');
  });
});

describe('panel order and copy', () => {
  it('drops informative checklist rows that repeat a rule, keeps the others', () => {
    const rules = [{ ruleId: 'Z-L2' }] as RuleRow[];
    const rows: CheckRow[] = [check(true), { ...check(null), ruleId: 'Z-L2' }, { ...check(null, 'Other note'), ruleId: 'B-OTHER' }];
    expect(checklistView(rows, rules).map((r) => r.label)).toEqual(['Row', 'Other note']);
  });

  it('keeps a row the tool assumed without checking, even when its rule is listed, marked assumed and not counted', () => {
    const rules = [{ ruleId: 'B-CONT' }] as RuleRow[];
    const assumed: CheckRow = { ...check(null, 'Road continues at that width to another public road'), ruleId: 'B-CONT', provided: 'Assumed, not verified' };
    const view = checklistView([check(true), assumed], rules);
    expect(view.map((r) => [r.label, r.assumed])).toEqual([
      ['Row', false],
      ['Road continues at that width to another public road', true],
    ]);
    expect(passCount([check(true), assumed]).text).toBe('1 of 1 checks pass');
  });

  it('keeps the rules of one track and collapses the other', () => {
    const r = (track: RuleRow['track']) => ({ ruleId: 'Z-FAR', track }) as RuleRow;
    const split = rulesForTrack([r(null), r('tower'), r('lowrise'), r('lowrise')], 'tower');
    expect(split.mine.length).toBe(2);
    expect(split.other.length).toBe(2);
  });

  it('says once, grammatically, that the tower is not allowed, and collapses its cards', () => {
    const refused = design({ available: false, reasons: ['Not allowed: a high-rise building needs a road at least 10.00 m wide (longest frontage 42.00 m on a 8 m road).'] });
    const result = {
      tracks: { tower: track({ allowed: false, reasons: refused.reasons }), lowrise: track({ id: 'lowrise' }) },
      designs: [refused, { ...refused, id: 'B' }, design({ id: 'C', track: 'lowrise' }), design({ id: 'D', track: 'lowrise' })],
    } as never;
    expect(sp(trackRefusal(result))).toBe('No tower: a high-rise building needs a road at least 10.00 m wide (longest frontage 42.00 m on an 8 m road).');
    expect(cardGroups(result).map((g) => g.label)).toEqual(['A, B: tower not allowed', 'Full block', 'Full block']);
  });
});

describe('keepUnits', () => {
  it('ties a number to its unit with no-break spaces', () => {
    expect(keepUnits('Design 14,997 sq m at 67.2 m, 75% kept')).toBe('Design 14,997\u00a0sq\u00a0m at 67.2\u00a0m, 75% kept');
    expect(keepUnits('The road is 8 m wide, 3 more')).toBe('The road is 8\u00a0m wide, 3 more');
  });
});

describe('shortTop', () => {
  it('reads the height row plainly', () => {
    expect(shortTop("Top 68.4 m with roof; limit at the top floor's nearest point 68.4 m")).toBe('68.4 m with roof; limit 68.4 m');
    expect(shortTop('1,099 sq m')).toBe('1,099 sq m');
  });
});

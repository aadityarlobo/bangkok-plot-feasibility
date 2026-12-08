// Turns an engine result into the strings the results panel shows. Pure, so it is tested without a DOM.
// Every number comes from the engine already rounded; this file only formats it and puts it in order.
// No rule number is written here: sentences either come from the engine or are built from its figures.

import { RULES } from '../../rules';
import type { RuleEntry, RuleFamily, Verification } from '../../rules';
import { fmt1, fmt2, fmtInt } from '../../engine/round';
import type { CheckRow, Design, DesignId, EngineResult, Note, Problem, ProblemCode, RuleRow, TrackId, TrackResult } from '../../engine';

export const TRACK_LABEL: Record<TrackId, string> = { tower: 'Tower', lowrise: 'Low-rise' };

export const area = (n: number): string => `${fmtInt(n)} sq m`;
export const metres1 = (n: number): string => `${fmt1(n)} m`;
export const floorsText = (n: number): string => (n === 1 ? '1 floor' : `${fmtInt(n)} floors`);

/** The four families drawn on the map, in the order of the rule buttons. */
export const MAP_FAMILIES = ['setback', 'height', 'area', 'open'] as const satisfies readonly RuleFamily[];
export type MapFamily = (typeof MAP_FAMILIES)[number];
export const isMapFamily = (f: RuleFamily): f is MapFamily => (MAP_FAMILIES as readonly RuleFamily[]).includes(f);

export const FAMILY_LABEL: Record<RuleFamily, string> = {
  setback: 'Setbacks',
  height: 'Height slope',
  area: 'Floor area',
  open: 'Open space',
  frontage: 'Frontage and facade',
  use: 'Use and class',
  parking: 'Parking',
};

/** What the map shows when a family is selected. */
export const FAMILY_MAP_TEXT: Record<MapFamily, string> = {
  setback: 'Orange strips: the setbacks taken off the plot, with their distances.',
  height: 'Purple: the height slope rising from the far side of the road, and the space above it.',
  area: 'Green: the level where the floor area cap is reached, and the floors it rules out.',
  open: 'Blue: the ground kept open, with its area.',
};

const FAMILY_ORDER: RuleFamily[] = ['setback', 'height', 'area', 'open', 'frontage', 'use', 'parking'];

/** Verification labels that need no marker. */
export const isVerified = (v: Verification): boolean => v === 'legal text' || v === 'legal text, two sources';

export const VERIFICATION_TEXT: Record<Verification, string> = {
  'legal text': 'Checked against the legal text.',
  'legal text, two sources': 'Checked against the legal text in two independent copies.',
  'secondary copy': 'Read in one secondary copy only; not checked against the legal text.',
  'not verified': 'Not verified: no legal text was read for this row.',
};

/** The short neutral tag for a rule that is not checked against the legal text, or null. */
export function verificationTag(v: Verification): string | null {
  if (v === 'secondary copy') return 'One secondary copy';
  if (v === 'not verified') return 'Not verified';
  return null;
}

// ---------------------------------------------------------------- plain words

const RULE_IDS = Object.keys(RULES).sort((a, b) => b.length - a.length);
const RULE_ID_PATTERN = new RegExp(`\\b(?:${RULE_IDS.map((id) => id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|')})\\b`, 'g');

/** Text with any internal rule code replaced by the rule's name, so no code reaches the screen. */
export function plainText(text: string): string {
  if (!text) return text;
  return text.replace(RULE_ID_PATTERN, (id) => (RULES as Record<string, RuleEntry | undefined>)[id]?.label.toLowerCase() ?? id);
}

/** "a 8 m road" → "an 8 m road": the article before a number read with a vowel sound (8, 11, 18, 80...). */
export function fixArticles(text: string): string {
  return text.replace(/\b([Aa]) (?=(\d+)(?:\.\d+)?\b)/g, (match, a: string, _x, offset: number, whole: string) => {
    const digits = /^\d+/.exec(whole.slice(offset + 2))?.[0] ?? '';
    const vowel = digits.startsWith('8') || digits === '11' || digits === '18';
    return vowel ? `${a}n ` : match;
  });
}

/** A number and its unit never part at a line end: "13,320 sq m" keeps together. */
export function keepUnits(text: string): string {
  return text.replace(/(\d) (?=(?:sq m|sq wah|m|%)(?![a-z]))/g, '$1\u00a0').replace(/\bsq m\b/g, 'sq\u00a0m');
}

const clean = (text: string): string => keepUnits(fixArticles(plainText(text)));

// ---------------------------------------------------------------- problems

/** The order errors are shown in: the most basic first, so a later one is never shown before its cause. */
const PROBLEM_ORDER: ProblemCode[] = [
  'outside-zone',
  'zone-data-mismatch',
  'self-crossing',
  'too-few-corners',
  'bad-corner',
  'corners-too-close',
  'edges-mismatch',
  'plot-too-small',
  'plot-too-large',
  'no-road-edge',
  'road-width-missing',
  'road-width-out-of-range',
  'road-width-conflict',
  'planned-width-out-of-range',
  'waterway-width-missing',
  'waterway-width-out-of-range',
  'bonus-route-missing',
  'input-out-of-range',
  'geometry-failed',
];

/** The one error to show: the first in priority order (outside the zone first). */
export function firstProblem(problems: readonly Problem[]): Problem | null {
  let best: Problem | null = null;
  let rank = Infinity;
  for (const p of problems) {
    const r = PROBLEM_ORDER.indexOf(p.code);
    const k = r < 0 ? PROBLEM_ORDER.length : r;
    if (k < rank) {
      rank = k;
      best = p;
    }
  }
  return best;
}

/** What the screen says for an error: the sentence, and the edge that needs fixing. */
export function problemSentence(p: Problem): string {
  if (p.code === 'no-road-edge') return 'No edge faces a public road. Set the edge that faces the road to Road.';
  return clean(p.message);
}

// ---------------------------------------------------------------- rules

export interface RuleGroup {
  family: RuleFamily;
  label: string;
  rows: RuleRow[];
  binding: boolean;
}

export function groupRules(rules: readonly RuleRow[]): RuleGroup[] {
  const groups: RuleGroup[] = [];
  for (const family of FAMILY_ORDER) {
    const rows = rules.filter((r) => r.family === family);
    if (rows.length) groups.push({ family, label: FAMILY_LABEL[family], rows, binding: rows.some((r) => r.binding) });
  }
  return groups;
}

/** Rules for one track (rows for both tracks included), and the rows that belong only to the other one. */
export function rulesForTrack(rules: readonly RuleRow[], track: TrackId): { mine: RuleRow[]; other: RuleRow[] } {
  return { mine: rules.filter((r) => r.track === null || r.track === track), other: rules.filter((r) => r.track !== null && r.track !== track) };
}

/** The rule table's plain statement for a row, when the row's id is in the table. */
export function ruleStatement(ruleId: string): string | null {
  const entry = (RULES as Record<string, RuleEntry | undefined>)[ruleId];
  return entry ? entry.statement : null;
}

// ---------------------------------------------------------------- checklist

export interface PassCount {
  pass: number;
  total: number;
  text: string;
  short: string;
  allPass: boolean;
}

/** Pass/fail rows only; informative rows (pass === null) are notes and are not counted. */
export function passCount(checklist: readonly CheckRow[]): PassCount {
  const judged = checklist.filter((c) => c.pass !== null);
  const pass = judged.filter((c) => c.pass === true).length;
  return { pass, total: judged.length, allPass: pass === judged.length, text: `${pass} of ${judged.length} checks pass`, short: `${pass}/${judged.length}` };
}

export interface CheckView {
  key: string;
  label: string;
  required: string;
  design: string;
  pass: boolean | null;
  note: string;
  /** An informational row the tool assumed without checking: shown with its own neutral mark, never counted. */
  assumed: boolean;
}

/** A row whose value the tool assumed and did not check (the engine says "Assumed, not verified"). */
export const isAssumed = (c: Pick<CheckRow, 'pass' | 'provided'>): boolean => c.pass === null && /^assumed, not verified/i.test(c.provided.trim());

/**
 * The checklist as shown: pass/fail rows, then notes that are not already rules in the rules list
 * (those would repeat the list word for word). Codes become names; the note keeps the exact overage.
 */
export function checklistView(rows: readonly CheckRow[], rules: readonly RuleRow[]): CheckView[] {
  const ruleIds = new Set(rules.map((r) => r.ruleId));
  return rows
    .filter((c) => c.pass !== null || !ruleIds.has(c.ruleId) || isAssumed(c))
    .map((c, i) => ({ key: `${c.ruleId}-${i}`, label: clean(c.label), required: clean(c.required), design: clean(shortTop(c.provided)), pass: c.pass, note: clean(c.note), assumed: isAssumed(c) }));
}

/** "Top 68.4 m with roof; limit at the top floor's nearest point 68.4 m" read as "68.4 m with roof; limit 68.4 m". */
export function shortTop(text: string): string {
  return text.replace(/^Top (.+?) with roof; limit at the top floor's nearest point (.+)$/, '$1 with roof; limit $2');
}

/** Floor area left unused under the cap: two whole sq m figures shown on screen. */
export function capLeft(track: TrackResult, design: Design): number {
  return Math.max(0, track.cap - design.floorArea);
}

// ---------------------------------------------------------------- what limits the design

/** The engine's limit, when it has the new shape (the engine may still send the old one). */
function limitOf(design: Design): Design['limit'] {
  const l = design.limit as unknown;
  return l && typeof l === 'object' && 'sentence' in l ? design.limit : null;
}

/** One sentence on what limits the design on this plot. */
export function limitSentence(design: Design, _track: TrackResult | null): string {
  if (!design.available) return clean(design.reasons[0] ?? 'This design does not fit.');
  if (design.pushed) {
    const failed = design.checklist.filter((c) => c.pass === false);
    if (!failed.length) return `Pushed: ${passCount(design.checklist).text}.`;
    return `Pushed past the rules: fails ${failed.map((c) => clean(c.label).toLowerCase()).join(', ')}.`;
  }
  const limit = limitOf(design);
  if (limit) return clean(limit.sentence);
  return clean(design.notes[0] ?? `${passCount(design.checklist).text}.`);
}

/** One short line for the design's card: the engine's own short form of what limits it, never a screen-made one. */
export function designLine(design: Design): string {
  if (!design.available) return clean(design.reasons[0] ?? 'Does not fit.');
  const limit = limitOf(design);
  if (limit) return limit.short;
  return clean(design.notes[0] ?? '');
}

/** Whether the summary marks a rule as limiting the design: only the rule the engine's limit names. */
export function limitsDesign(rule: RuleRow, design: Design | null): boolean {
  return !!design && design.available && !design.pushed && design.limit?.ruleId === rule.ruleId;
}

/** Engine notes about a design worth reading, without the rounding remainder note. */
export function designNotes(design: Design): string[] {
  return design.notes.filter((n) => !/left unbuilt\.$/.test(n)).map(clean);
}

// ---------------------------------------------------------------- headline

export interface Figure {
  label: string;
  value: string;
  /** A second, quieter figure under the value, e.g. the height with the roof. */
  sub?: string;
  /** Definition shown on tap or keyboard. */
  definition?: string;
  fail?: boolean;
}

export interface HeadlineView {
  designId: DesignId;
  title: string;
  figures: Figure[];
  sentence: string;
  pushed: boolean;
}

const cap1 = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Height figures, labelled the way the engine labels them where it does. */
export function heightFigures(design: Design): { deck: string; withRoof: string; deckLabel: string; withRoofLabel: string } {
  const h = (design as Partial<Design>).heights;
  return {
    deck: metres1(h?.roofDeck.value ?? design.height.roofDeck),
    withRoof: metres1(h?.withRoof.value ?? design.height.withRoof),
    deckLabel: h?.roofDeck.label ?? 'to the roof deck',
    withRoofLabel: h?.withRoof.label ?? 'with the roof allowance',
  };
}

/** The sellable or lettable arithmetic in one line, when the engine gives it. */
export function usableSentence(design: Design): string | null {
  const u = (design as Partial<Design>).usable;
  return u?.sentence ? clean(u.sentence) : null;
}

export function headlineView(design: Design, track: TrackResult | null, plotArea: number | null = null): HeadlineView {
  const word = cap1(design.saleableWord);
  const h = heightFigures(design);
  const checks = passCount(design.checklist);
  return {
    designId: design.id,
    title: `${design.id}. ${design.name}${design.pushed ? ', pushed' : ''}`,
    figures: [
      { label: 'Floor area', value: area(design.floorArea), definition: 'Total floor area of every storey.' },
      { label: 'Floors', value: fmtInt(design.floorsCount) },
      { label: 'Height', value: h.deck, sub: `${h.withRoof} with roof`, definition: `${h.deck} ${h.deckLabel}; ${h.withRoof} ${h.withRoofLabel}.` },
      {
        label: 'Floor area ratio',
        value: fmt2(design.far),
        definition: plotArea !== null ? `Floor area divided by the plot area of ${fmt1(plotArea)} sq m.` : 'Floor area divided by the plot area.',
      },
      { label: word, value: area(design.saleableArea), definition: usableSentence(design) ?? `${word} floor area at the assumed share.` },
      { label: 'Checks', value: checks.short, definition: 'Checklist rows that pass, of the rows that can pass or fail.', fail: !checks.allPass },
    ],
    sentence: limitSentence(design, track),
    pushed: design.pushed !== null,
  };
}

// ---------------------------------------------------------------- tables

export interface FloorTable {
  rows: { level: string; top: string; area: string; running: string }[];
  total: string;
}

export function floorTable(design: Design): FloorTable {
  return {
    rows: design.floors.map((f) => ({ level: fmtInt(f.level), top: fmt1(f.top), area: fmtInt(f.area), running: fmtInt(f.runningTotal) })),
    total: fmtInt(design.floorArea),
  };
}

export interface CompareRow {
  label: string;
  a: string;
  b: string;
  /** The first design minus the second, signed, with its unit; a plain word when the two cannot be compared. */
  diff: string;
  /** Which figure is better, only where more is plainly better (floor area, its ratio, sellable area, checks). */
  better: 'a' | 'b' | null;
}

const MINUS = '−';

/** A signed difference shown at the precision of its figures: "+5,701 sq m", "−14", "Same". */
function signed(d: number, format: (n: number) => string, unit = ''): string {
  const text = format(Math.abs(d));
  if (Number(text.replace(/,/g, '')) === 0) return 'Same';
  return `${d > 0 ? '+' : MINUS}${text}${unit ? ` ${unit}` : ''}`;
}

function moreIsBetter(x: number, y: number, format: (n: number) => string): 'a' | 'b' | null {
  if (format(x) === format(y)) return null;
  return x > y ? 'a' : 'b';
}

/** The two designs side by side, with the unit in the row label so no figure cell wraps. */
export function compareRows(a: Design, b: Design): CompareRow[] {
  const num = (label: string, f: (d: Design) => number, format: (n: number) => string, unit: string, ranked = false): CompareRow => ({
    label,
    a: format(f(a)),
    b: format(f(b)),
    // Differences come from the shown (rounded) figures, so a row always adds up on screen.
    diff: signed(Number(format(f(a)).replace(/,/g, '')) - Number(format(f(b)).replace(/,/g, '')), format, unit),
    better: ranked ? moreIsBetter(f(a), f(b), format) : null,
  });
  const ca = passCount(a.checklist);
  const cb = passCount(b.checklist);
  const fails = (c: PassCount) => c.total - c.pass;
  const units: CompareRow[] =
    a.units !== null || b.units !== null
      ? a.units !== null && b.units !== null
        ? [num('Units', (d) => d.units ?? 0, fmtInt, '')]
        : [{ label: 'Units', a: a.units === null ? '-' : fmtInt(a.units), b: b.units === null ? '-' : fmtInt(b.units), diff: 'Not comparable', better: null }]
      : [];
  return [
    { label: 'Track', a: TRACK_LABEL[a.track], b: TRACK_LABEL[b.track], diff: a.track === b.track ? 'Same' : 'Different', better: null },
    num('Floors', (d) => d.floorsCount, fmtInt, ''),
    num('Height, m', (d) => d.height.roofDeck, fmt1, 'm'),
    num('Floor area, sq m', (d) => d.floorArea, fmtInt, 'sq m', true),
    num('Floor area ratio', (d) => d.far, fmt2, '', true),
    num('Ground floor, sq m', (d) => d.groundCoverage, fmtInt, 'sq m'),
    num('Open space, sq m', (d) => d.openProvided, fmtInt, 'sq m'),
    num('Planted ground, sq m', (d) => d.plantedProvided, fmtInt, 'sq m'),
    num(`${cap1(a.saleableWord)}, sq m`, (d) => d.saleableArea, fmtInt, 'sq m', true),
    ...units,
    num('Parking spaces', (d) => d.parkingSpaces, fmtInt, ''),
    {
      label: 'Checks',
      a: ca.short,
      b: cb.short,
      diff: fails(ca) === fails(cb) ? (fails(ca) === 0 ? 'Both pass' : 'Same') : `${fails(ca) < fails(cb) ? a.id : b.id} fails fewer`,
      better: fails(ca) === fails(cb) ? null : fails(ca) < fails(cb) ? 'a' : 'b',
    },
  ];
}

/** One sentence on the trade between two designs, from the figures the table shows. */
export function compareSentence(a: Design, b: Design): string {
  const n = (x: number) => Number(fmtInt(x).replace(/,/g, ''));
  const dArea = n(a.floorArea) - n(b.floorArea);
  const dFloors = a.floorsCount - b.floorsCount;
  const dPlanted = n(a.plantedProvided) - n(b.plantedProvided);
  const sqm = (x: number) => `${fmtInt(Math.abs(x))} sq m`;
  const head = dArea === 0 ? `${a.id} and ${b.id} give the same floor area` : `${a.id} gives ${sqm(dArea)} ${dArea > 0 ? 'more' : 'less'} floor area than ${b.id}`;
  const floors =
    dFloors === 0 ? 'the same number of floors' : `${fmtInt(Math.abs(dFloors))} ${dFloors > 0 ? 'more' : 'fewer'} ${Math.abs(dFloors) === 1 ? 'floor' : 'floors'}`;
  const planted = dPlanted === 0 ? 'the same planted ground' : `${sqm(dPlanted)} ${dPlanted > 0 ? 'more' : 'less'} planted ground`;
  return `${head}, with ${floors} and ${planted}.`;
}

// ---------------------------------------------------------------- designs and tracks

/** The one line above the designs when a track is not allowed, or null. */
export function trackRefusal(result: EngineResult): string | null {
  const t = result.tracks;
  if (!t) return null;
  const off = (['tower', 'lowrise'] as const).filter((id) => !t[id].allowed);
  if (!off.length) return null;
  return off
    .map((id) => {
      const reason = clean(t[id].reasons[0] ?? '').replace(/^Not allowed:\s*/i, '');
      const head = id === 'tower' ? 'No tower' : 'No low-rise design';
      return reason ? `${head}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : `${head} on this plot.`;
    })
    .join(' ');
}

export interface CardGroup {
  /** One card per offered design; designs refused with their track share one greyed row. */
  kind: 'design' | 'refused';
  ids: DesignId[];
  label: string;
}

/** Cards in order; refused designs of a refused track collapse into one row ("A, B: tower not allowed"). */
export function cardGroups(result: EngineResult): CardGroup[] {
  const out: CardGroup[] = [];
  const refused = (d: Design) => !d.available && result.tracks !== null && !result.tracks[d.track].allowed;
  for (const d of result.designs) {
    if (refused(d)) {
      const last = out[out.length - 1];
      const label = `${d.track === 'tower' ? 'tower' : 'low-rise'} not allowed`;
      if (last?.kind === 'refused' && last.label.endsWith(label)) {
        last.ids.push(d.id);
        last.label = `${last.ids.join(', ')}: ${label}`;
      } else out.push({ kind: 'refused', ids: [d.id], label: `${d.id}: ${label}` });
    } else out.push({ kind: 'design', ids: [d.id], label: d.name });
  }
  return out;
}

export interface TrackView {
  id: TrackId;
  label: string;
  allowed: boolean;
  reasons: string[];
  facts: Figure[];
}

export function trackView(t: TrackResult): TrackView {
  const facts: Figure[] = t.allowed
    ? [
        { label: 'Buildable footprint', value: area(t.footprintArea), definition: 'The plot minus the setbacks.' },
        ...(t.groundPlateArea !== null ? [{ label: 'Ground plate', value: area(t.groundPlateArea), definition: 'The footprint after the open space and planting it must leave.' }] : []),
        { label: 'Floor area cap', value: area(t.cap) },
        { label: 'Cap reached', value: t.capLevel ? `Floor ${fmtInt(t.capLevel.level)}, ${metres1(t.capLevel.height)}` : 'Not reached' },
        ...t.heightAtSetbackLine.map((h) => ({ label: `Height allowed at the setback line${t.heightAtSetbackLine.length > 1 ? `, ${h.roadName ?? 'road'}` : ''}`, value: metres1(h.height) })),
      ]
    : [];
  return { id: t.id, label: TRACK_LABEL[t.id], allowed: t.allowed, reasons: t.reasons.map(clean), facts };
}

// ---------------------------------------------------------------- notes

/** Short forms of the engine's notes; anything not listed keeps the engine's words. */
export function noteTexts(result: EngineResult): string[] {
  const out: string[] = [];
  const planned = new Map<string, { name: string; planned: number; width: number }>();
  for (const e of result.plot?.edges ?? []) {
    if (e.kind === 'road' && e.roadKey && e.plannedWidth !== null && e.width !== null && e.plannedWidth > e.width && !planned.has(e.roadKey)) {
      planned.set(e.roadKey, { name: e.roadName ?? 'The road', planned: e.plannedWidth, width: e.width });
    }
  }
  let plannedSaid = false;
  for (const n of result.notes as Note[]) {
    if (n.code === 'planned-road' && planned.size) {
      if (plannedSaid) continue;
      plannedSaid = true;
      for (const p of planned.values()) out.push(`${p.name} is planned at ${fmtNum(p.planned)} m: setbacks use ${fmtNum(p.planned)} m, frontage and slope use ${fmtNum(p.width)} m.`);
      continue;
    }
    out.push(clean(n.message));
  }
  return [...new Set(out)];
}

const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : fmt1(n));

// ---------------------------------------------------------------- whole view (used by the end-to-end test)

export interface ResultView {
  headline: HeadlineView | null;
  groups: RuleGroup[];
  tracks: TrackView[];
  cards: { id: DesignId; name: string; available: boolean; floors: string; height: string; floorArea: string; checks: string; line: string }[];
  checklist: CheckView[];
  floors: FloorTable | null;
}

export function resultView(result: EngineResult, design: Design | null): ResultView {
  const track = design && result.tracks ? result.tracks[design.track] : null;
  return {
    headline: design ? headlineView(design, track, result.plot?.area ?? null) : null,
    groups: groupRules(design ? rulesForTrack(result.rules, design.track).mine : result.rules),
    tracks: result.tracks ? [trackView(result.tracks.tower), trackView(result.tracks.lowrise)] : [],
    cards: result.designs.map((d) => ({
      id: d.id,
      name: d.name,
      available: d.available,
      floors: floorsText(d.floorsCount),
      height: metres1(d.height.roofDeck),
      floorArea: area(d.floorArea),
      checks: passCount(d.checklist).text,
      line: designLine(d),
    })),
    checklist: design ? checklistView(design.checklist, result.rules) : [],
    floors: design && design.available ? floorTable(design) : null,
  };
}

/** The bonus condition with its number filled in (SPEC 15.H). */
export function bonusCondition(result: EngineResult | null): string | null {
  if (!result) return null;
  const bonus = (result as Partial<EngineResult>).bonus;
  if (bonus?.condition) return clean(bonus.condition);
  for (const d of result.designs) {
    const row = d.checklist.find((c) => c.ruleId === 'Z-BONUS');
    if (row) return clean(row.required);
  }
  return null;
}

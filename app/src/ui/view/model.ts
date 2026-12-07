// Turns an engine result into the strings the results panel shows. Pure, so it is tested without a DOM.
// Every number comes from the engine already rounded; this file only formats it. The one subtraction
// (floor area left unused under the cap) works on two whole sq m figures the screen already shows.

import { RULES } from '../../rules';
import type { RuleEntry, RuleFamily, Verification } from '../../rules';
import { fmt1, fmt2, fmtInt } from '../../engine/round';
import type { CheckRow, Design, DesignId, EngineResult, RuleRow, TrackId, TrackResult } from '../../engine';

export const TRACK_LABEL: Record<TrackId, string> = { tower: 'Tower', lowrise: 'Low-rise' };

export const area = (n: number): string => `${fmtInt(n)} sq m`;
export const metres1 = (n: number): string => `${fmt1(n)} m`;
export const floorsText = (n: number): string => (n === 1 ? '1 floor' : `${fmtInt(n)} floors`);

/** The four families drawn on the map, in the order of the legend. */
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

/** What the map shows when a family is selected (SPEC 5, rule attribution). */
export const FAMILY_MAP_TEXT: Record<MapFamily, string> = {
  setback: 'Orange strips on the ground: the setbacks taken off the plot.',
  height: 'Purple: the part of the buildable footprint above the height slope, floor by floor.',
  area: 'Green: floors the floor area cap leaves unbuilt.',
  open: 'Blue: ground kept open for open space and planting.',
};

const FAMILY_ORDER: RuleFamily[] = ['setback', 'height', 'area', 'open', 'frontage', 'use', 'parking'];

/** Verification labels that need no warning marker. */
export const isVerified = (v: Verification): boolean => v === 'legal text' || v === 'legal text, two sources';

export const VERIFICATION_TEXT: Record<Verification, string> = {
  'legal text': 'Checked against the legal text.',
  'legal text, two sources': 'Checked against the legal text in two independent copies.',
  'secondary copy': 'Read in one secondary copy only; not checked against the legal text.',
  'not verified': 'Not verified: no legal text was read for this row.',
};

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

/** The rule table's plain statement for a row, when the row's id is in the table. */
export function ruleStatement(ruleId: string): string | null {
  const entry = (RULES as Record<string, RuleEntry | undefined>)[ruleId];
  return entry ? entry.statement : null;
}

export interface PassCount {
  pass: number;
  total: number;
  text: string;
  allPass: boolean;
}

/** Pass/fail rows only; informative rows (pass === null) are notes and are not counted. */
export function passCount(checklist: readonly CheckRow[]): PassCount {
  const judged = checklist.filter((c) => c.pass !== null);
  const pass = judged.filter((c) => c.pass === true).length;
  return { pass, total: judged.length, allPass: pass === judged.length, text: `${pass} of ${judged.length} checks pass` };
}

/** Floor area left unused under the cap: two whole sq m figures shown on screen. */
export function capLeft(track: TrackResult, design: Design): number {
  return Math.max(0, track.cap - design.floorArea);
}

/** One sentence on what limits the design on this plot, from the track's binding rules and the design's stop. */
export function limitSentence(design: Design, track: TrackResult | null): string {
  if (!design.available) return design.reasons[0] ?? 'This design does not fit.';
  if (design.pushed) {
    const failed = design.checklist.filter((c) => c.pass === false);
    if (!failed.length) return `Pushed: ${passCount(design.checklist).text}.`;
    return `Pushed past the rules: fails ${failed.map((c) => c.label.toLowerCase()).join(', ')}.`;
  }
  if (!track) return '';
  if (design.limit === 'cap') {
    return `Limited by the floor area cap: ${area(design.floorArea)} of the ${area(track.cap)} allowed.`;
  }
  if (design.limit === 'height') {
    const left = capLeft(track, design);
    if (track.id === 'tower') {
      return left > 0 ? `Limited by the height slope: ${area(left)} of the allowed floor area cannot be used.` : 'Limited by the height slope.';
    }
    // The low-rise track stops under 23 m or at the slope, whichever is lower; the engine's binding list does not say which.
    return left > 0
      ? `Limited by height: a low-rise building stays under 23 m and under the height slope, so ${area(left)} of its floor area cap cannot be used.`
      : 'Limited by height: a low-rise building stays under 23 m and under the height slope.';
  }
  return design.notes[0] ?? `${design.name}: ${passCount(design.checklist).text}.`;
}

/** One line on what makes the design different, from the engine's notes, else from its stop. */
export function designLine(design: Design): string {
  if (!design.available) return design.reasons[0] ?? 'Does not fit.';
  if (design.notes.length) return design.notes[0];
  if (design.limit === 'cap') return 'Reaches the floor area cap.';
  if (design.limit === 'height') return design.track === 'tower' ? 'One plate on every floor, up to the height slope.' : 'Stops at the low-rise height.';
  return '';
}

export interface Figure {
  label: string;
  value: string;
  /** Hover explanation for jargon. */
  hint?: string;
}

export interface HeadlineView {
  designId: DesignId;
  title: string;
  figures: Figure[];
  sentence: string;
  pushed: boolean;
}

export function headlineView(design: Design, track: TrackResult | null): HeadlineView {
  const word = design.saleableWord.charAt(0).toUpperCase() + design.saleableWord.slice(1);
  return {
    designId: design.id,
    title: `${design.id}. ${design.name}${design.pushed ? ', pushed' : ''}`,
    figures: [
      { label: 'Floor area', value: area(design.floorArea), hint: 'Total floor area of all storeys (gross floor area).' },
      { label: 'Floors', value: fmtInt(design.floorsCount) },
      { label: 'Height', value: metres1(design.height.roofDeck), hint: `To the roof deck; ${metres1(design.height.withRoof)} with the roof allowance.` },
      { label: 'Floor area ratio', value: fmt2(design.far), hint: 'Total floor area divided by the plot area (FAR).' },
      { label: word, value: area(design.saleableArea), hint: `${word} floor area at the assumed share.` },
    ],
    sentence: limitSentence(design, track),
    pushed: design.pushed !== null,
  };
}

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
}

export function compareRows(a: Design, b: Design): CompareRow[] {
  const row = (label: string, f: (d: Design) => string): CompareRow => ({ label, a: f(a), b: f(b) });
  return [
    row('Track', (d) => TRACK_LABEL[d.track]),
    row('Floors', (d) => fmtInt(d.floorsCount)),
    row('Height', (d) => metres1(d.height.roofDeck)),
    row('Floor area', (d) => area(d.floorArea)),
    row('Floor area ratio', (d) => fmt2(d.far)),
    row('Ground coverage', (d) => area(d.groundCoverage)),
    row('Open space', (d) => `${area(d.openProvided)} of ${fmtInt(d.openRequired)}`),
    row('Planted', (d) => `${area(d.plantedProvided)} of ${fmtInt(d.plantedRequired)}`),
    row('Sellable or lettable', (d) => area(d.saleableArea)),
    row('Units', (d) => (d.units === null ? 'Not applicable' : fmtInt(d.units))),
    row('Parking spaces', (d) => fmtInt(d.parkingSpaces)),
    row('Checks', (d) => passCount(d.checklist).text),
  ];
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
        { label: 'Buildable footprint', value: area(t.footprintArea), hint: 'The plot minus the setbacks.' },
        ...(t.groundPlateArea !== null ? [{ label: 'Ground plate', value: area(t.groundPlateArea), hint: 'The footprint after the open space and planting it must leave.' }] : []),
        { label: 'Floor area cap', value: area(t.cap) },
        { label: 'Cap reached', value: t.capLevel ? `Floor ${fmtInt(t.capLevel.level)}, ${metres1(t.capLevel.height)}` : 'Not reached' },
        ...t.heightAtSetbackLine.map((h) => ({ label: `Height allowed at the setback line${t.heightAtSetbackLine.length > 1 ? `, ${h.roadName ?? 'road'}` : ''}`, value: metres1(h.height) })),
      ]
    : [];
  return { id: t.id, label: TRACK_LABEL[t.id], allowed: t.allowed, reasons: t.reasons, facts };
}

/** Everything the panel shows for one result and one design; used by the panel and the end-to-end test. */
export interface ResultView {
  headline: HeadlineView | null;
  groups: RuleGroup[];
  tracks: TrackView[];
  cards: { id: DesignId; name: string; available: boolean; floors: string; height: string; floorArea: string; checks: string; line: string }[];
  checklist: CheckRow[];
  floors: FloorTable | null;
}

export function resultView(result: EngineResult, design: Design | null): ResultView {
  const track = design && result.tracks ? result.tracks[design.track] : null;
  return {
    headline: design ? headlineView(design, track) : null,
    groups: groupRules(result.rules),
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
    checklist: design ? design.checklist : [],
    floors: design && design.available ? floorTable(design) : null,
  };
}

/** The bonus condition with its number filled in, from the first design that has one (SPEC 15.H). */
export function bonusCondition(result: EngineResult | null): string | null {
  if (!result) return null;
  for (const d of result.designs) {
    const row = d.checklist.find((c) => c.ruleId === 'Z-BONUS');
    if (row) return row.required;
  }
  return null;
}

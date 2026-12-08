// What the assistant is told about the screen: the inputs, the plot and its edges, the roads it faces,
// the shown design's figures and limit sentence, every check, the designs, the notes and the road names
// in the site data. Figures are the strings the screen shows, so answers quote them exactly. The whole
// context stays under 6 KB; the road name list is cut first, then the notes.

import type { EdgeDetail } from '../data/resolve';
import { formatOneDp, formatRaiNganWah } from '../data/units';
import { shownRoadName } from '../data/placeNames';
import type { Design, EngineResult } from '../engine';
import { untouchedRoadShape, type CaseState } from '../state/store';
import { shownDesign, type ResultsState } from '../state/results';
import { roadTitle } from '../ui/roadTitle';
import { checklistView, designLine, firstProblem, headlineView, noteTexts, problemSentence, trackRefusal } from '../ui/view/model';

export const MAX_CONTEXT_BYTES = 6 * 1024;

/** Turns the ids in the context (R1, edge 1) back into the store's keys. */
export interface ContextRefs {
  roads: Record<string, string>;
  roadNames: Record<string, string>;
  edges: string[];
}

type CaseView = Pick<CaseState, 'inputs' | 'shape' | 'deedArea' | 'drawing' | 'drawWay' | 'dimension' | 'theme' | 'site'>;
type ResultsView = Pick<ResultsState, 'result' | 'selected' | 'pushed' | 'compare' | 'problems' | 'stale'>;

export interface ContextInput {
  cs: CaseView;
  rs: ResultsView;
  edges: readonly EdgeDetail[];
  /** Site notes the screen shows (overlaps, frontage on Sukhumvit). */
  siteNotes: readonly string[];
  /** The theme in use, when the preference is "system". */
  themeShown: 'light' | 'dark';
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
const m1 = (n: number) => `${formatOneDp(n)} m`;

function designSummary(d: Design) {
  return {
    id: d.id,
    name: d.name,
    available: d.available,
    passesAllChecks: d.available ? d.valid : false,
    ...(d.available ? { floorArea: `${Math.round(d.floorArea).toLocaleString('en-GB')} sq m`, floors: d.floorsCount, line: designLine(d) } : { why: designLine(d) }),
  };
}

export function buildContext({ cs, rs, edges, siteNotes, themeShown }: ContextInput): { context: Record<string, unknown>; refs: ContextRefs } {
  const refs: ContextRefs = { roads: {}, roadNames: {}, edges: edges.map((e) => e.cornerId) };
  const roadIds = new Map<string, string>();
  for (const e of edges) {
    if (e.kind !== 'road' || !e.roadKey || roadIds.has(e.roadKey)) continue;
    const id = `R${roadIds.size + 1}`;
    roadIds.set(e.roadKey, id);
    refs.roads[id] = e.roadKey;
    refs.roadNames[id] = roadTitle(e);
  }

  const { inputs } = cs;
  const rect = untouchedRoadShape(cs);
  const closed = inputs.plot.length >= 3;
  const result: EngineResult | null = rs.result;
  const design = shownDesign(rs);
  const track = design && result?.tracks ? result.tracks[design.track] : null;
  const problem = firstProblem(rs.problems);

  const context: Record<string, unknown> = {
    inputs: {
      buildingType: inputs.buildingType,
      floorToFloorHeight: m1(inputs.floorHeight),
      floorAreaBonus: inputs.bonusPct ? `${inputs.bonusPct}%, route ${inputs.bonusRoute}` : 'none',
      deedArea: cs.deedArea === null ? null : `${formatOneDp(cs.deedArea)} sq m (${formatRaiNganWah(cs.deedArea)})`,
      plotMadeBy: cs.drawing ? `drawing now (${cs.drawWay})` : !closed ? 'no plot yet' : rect ? 'from the road' : cs.shape?.kind === 'building' ? 'from a building outline' : 'corners',
      ...(rect ? { frontage: m1(rect.frontage), depth: m1(rect.depth) } : {}),
      view: cs.dimension,
      theme: themeShown,
    },
  };

  if (closed) {
    context.plot = {
      area: result?.plot ? `${formatOneDp(result.plot.area)} sq m` : null,
      areaThai: result?.plot ? formatRaiNganWah(result.plot.area) : null,
      corners: inputs.plot.length,
      edges: edges.map((e, i) => ({
        edge: i + 1,
        length: m1(e.length),
        faces: e.kind,
        setBy: e.auto ? 'auto' : 'user',
        ...(e.kind === 'road' && e.roadKey ? { road: roadIds.get(e.roadKey) } : {}),
        ...(e.kind === 'waterway' && e.width !== null ? { waterwayWidth: m1(e.width) } : {}),
      })),
    };
    const roads = [...roadIds.entries()].map(([key, id]) => {
      const d = edges.find((e) => e.roadKey === key) as EdgeDetail;
      return {
        id,
        name: roadTitle(d),
        legalWidth: d.width === null ? 'unknown, needed' : m1(d.width),
        widthFrom: d.widthSource === 'user' ? 'typed by the user' : d.widthSource === 'register' ? 'city road register' : 'none',
        plannedWidth: d.plannedWidth === null ? null : m1(d.plannedWidth),
      };
    });
    if (roads.length) context.roads = roads;
  }

  if (problem) context.problem = problemSentence(problem);
  if (rs.stale) context.resultIsUpdating = true;
  if (design) {
    const view = headlineView(design, track, result?.plot?.area ?? null);
    context.shownDesign = {
      title: view.title,
      track: design.track,
      figures: Object.fromEntries(view.figures.map((f) => [f.label, f.sub ? `${f.value} (${f.sub})` : f.value])),
      limit: view.sentence,
    };
    context.checks = checklistView(design.checklist, result?.rules ?? []).map((c) => ({
      rule: c.label,
      result: c.pass === null ? (c.assumed ? 'assumed' : 'note') : c.pass ? 'pass' : 'fail',
      required: c.required,
      design: c.design,
    }));
  } else if (result && closed) {
    context.noDesign = trackRefusal(result) ?? 'No design fits this plot.';
  }
  if (result && closed) {
    context.designs = result.designs.map(designSummary);
    context.comparingWith = rs.compare;
  }
  const notes = [...siteNotes, ...(result && closed ? noteTexts(result) : [])];
  if (notes.length) context.notes = notes;
  const names = [...new Set((cs.site?.roads ?? []).filter((r) => r.register && r.name).map((r) => shownRoadName(r.name) as string))].sort();
  context.roadNamesInSiteData = names;

  // Keep under the limit: fewer road names, then fewer notes, then shorter checks.
  while (bytes(context) > MAX_CONTEXT_BYTES && names.length) names.splice(Math.max(0, names.length - 20));
  if (!names.length) delete context.roadNamesInSiteData;
  while (bytes(context) > MAX_CONTEXT_BYTES && Array.isArray(context.notes) && context.notes.length) (context.notes as string[]).pop();
  if (bytes(context) > MAX_CONTEXT_BYTES && Array.isArray(context.checks)) context.checks = (context.checks as { rule: string; result: string }[]).map((c) => ({ rule: c.rule, result: c.result }));
  if (bytes(context) > MAX_CONTEXT_BYTES) delete context.designs;
  return { context, refs };
}

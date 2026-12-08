// Each checked action becomes one call to an action the stores already have, so undo, redo and the
// share link keep working. Each returns a short line for the screen with its own Undo:
// - plot edits (deed area, frontage and depth, road width, edge type, example, clear) go through the
//   plot's undo history; their Undo steps back while those steps are still the latest ones;
// - settings, the shown design, compare, the view and the theme put back the value from before, while
//   the value is still the one set here.

import { formatOneDp, formatRaiNganWah } from '../data/units';
import type { DesignId } from '../engine';
import { useCaseStore, untouchedRoadShape } from '../state/store';
import { useResultsStore } from '../state/results';
import { exampleCase } from '../ui/examplePlot';
import type { BuildingType, CaseInputs } from '../types';
import type { ContextRefs } from './context';
import type { Action } from './validate';

export interface Line {
  text: string;
  /** done: changed; not: not done, with the reason; wait: will happen after the user acts on the map. */
  kind: 'done' | 'not' | 'wait';
  undo?: () => void;
  canUndo?: () => boolean;
}

/** Frontage and depth waiting for a plot "from the road" to be placed. */
export interface PendingSides {
  frontage: number | null;
  depth: number | null;
}

const cs = useCaseStore.getState;
const rs = useResultsStore.getState;

const TYPE_TEXT: Record<BuildingType, string> = { condo: 'condominium', office: 'office' };
const KIND_TEXT = { road: 'public road', neighbour: 'neighbour', waterway: 'waterway' } as const;
const m1 = (n: number) => `${formatOneDp(n)} m`;

/** Runs plot edits and returns an Undo that steps back over exactly the history steps they added. */
export function viaHistory(run: () => void): Pick<Line, 'undo' | 'canUndo'> {
  const before = new Set(cs().past);
  run();
  const mine = cs().past.filter((p) => !before.has(p));
  if (!mine.length) return {};
  const canUndo = () => {
    const past = cs().past;
    return past.length >= mine.length && mine.every((p, i) => past[past.length - mine.length + i] === p);
  };
  return {
    canUndo,
    undo: () => {
      if (!canUndo()) return;
      for (let i = 0; i < mine.length; i++) cs().undo();
    },
  };
}

function setting<K extends 'buildingType' | 'floorHeight' | 'bonusPct' | 'bonusRoute'>(pairs: [K, CaseInputs[K]][]): Pick<Line, 'undo' | 'canUndo'> {
  const before = pairs.map(([k]) => [k, cs().inputs[k]] as [K, CaseInputs[K]]);
  for (const [k, v] of pairs) cs().setSetting(k, v);
  const canUndo = () => pairs.every(([k, v]) => cs().inputs[k] === v);
  return { canUndo, undo: () => canUndo() && before.forEach(([k, v]) => cs().setSetting(k, v)) };
}

const not = (text: string): Line => ({ text, kind: 'not' });

/** Sets frontage and depth on a plot that is still the untouched road rectangle. */
export function applySides(p: PendingSides): Line[] {
  if (!untouchedRoadShape(cs())) return [not('Not done: the plot is no longer a plain rectangle from the road.')];
  const lines: Line[] = [];
  const parts: string[] = [];
  const undo = viaHistory(() => {
    if (p.frontage !== null) {
      cs().setFrontage(p.frontage);
      parts.push(`Frontage set to ${m1(p.frontage)}`);
    }
    if (p.depth !== null) {
      cs().setDepth(p.depth);
      parts.push(`${parts.length ? 'depth' : 'Depth set'} to ${m1(p.depth)}`);
    }
  });
  lines.push({ text: parts.join(', '), kind: 'done', ...undo });
  return lines;
}

export interface Applied {
  lines: Line[];
  /** Set when frontage and depth wait for the user to place a plot from the road. */
  pending: PendingSides | null;
}

export function applyAction(a: Action, refs: ContextRefs): Applied {
  const s = cs();
  const closed = s.inputs.plot.length >= 3 && !s.drawing;
  const one = (line: Line): Applied => ({ lines: [line], pending: null });

  switch (a.type) {
    case 'building_type':
      return one({ text: `Building type set to ${TYPE_TEXT[a.value]}`, kind: 'done', ...setting([['buildingType', a.value]]) });
    case 'floor_height':
      return one({ text: `Floor-to-floor height set to ${m1(a.metres)}`, kind: 'done', ...setting([['floorHeight', a.metres]]) });
    case 'bonus': {
      if (a.percent === 0) return one({ text: 'Floor area bonus off', kind: 'done', ...setting([['bonusPct', 0]]) });
      const route = a.route === 'unchanged' ? null : a.route;
      const text = `Floor area bonus set to ${a.percent}%${route ? `, ${route} route` : ''}`;
      return one({ text, kind: 'done', ...(route ? setting<'bonusPct' | 'bonusRoute'>([['bonusPct', a.percent], ['bonusRoute', route]]) : setting([['bonusPct', a.percent]])) });
    }
    case 'deed_area': {
      if (!closed) return one(not('Not done: make the plot first, then type the deed area.'));
      const thai = /rai/.test(a.said);
      const text = `Deed area set to ${a.said}${thai ? ` (${formatOneDp(a.sqm)} sq m)` : ` (${formatRaiNganWah(a.sqm)})`}`;
      return one({ text, kind: 'done', ...viaHistory(() => cs().setDeedArea(a.sqm)) });
    }
    case 'road_sides': {
      const sides = { frontage: a.frontage, depth: a.depth };
      if (!s.drawing && untouchedRoadShape(s)) return { lines: applySides(sides), pending: null };
      if (!s.site) return one(not('Not done: the map is still loading.'));
      const said = [a.frontage !== null ? `frontage ${m1(a.frontage)}` : null, a.depth !== null ? `depth ${m1(a.depth)}` : null].filter(Boolean).join(' and ');
      const undo = s.drawing && s.drawWay === 'road' ? {} : viaHistory(() => cs().startDrawing('road'));
      return { lines: [{ text: `From the road: press the road edge where the plot starts, then place the plot. Then ${said} are set.`, kind: 'wait', ...undo }], pending: sides };
    }
    case 'road_width': {
      const key = refs.roads[a.road];
      if (!closed || !key) return one(not(`Not done: the plot does not face road ${a.road}.`));
      const name = refs.roadNames[a.road] ?? `road ${a.road}`;
      return one({ text: `Legal width of ${name} set to ${m1(a.metres)}`, kind: 'done', ...viaHistory(() => cs().setRoadWidth(key, a.metres)) });
    }
    case 'edge_type': {
      const id = refs.edges[a.edge - 1];
      if (!closed || !id || !s.inputs.plot.some((c) => c.id === id)) return one(not(`Not done: there is no edge ${a.edge}.`));
      const text = a.kind === 'auto' ? `Edge ${a.edge} back to automatic` : `Edge ${a.edge} set to ${KIND_TEXT[a.kind]}`;
      const undo = viaHistory(() => cs().setEdgeKind(id, a.kind));
      return one({ text: undo.undo ? text : `${text}, as it was`, kind: 'done', ...undo });
    }
    case 'choose_design': {
      const r = rs();
      const d = r.result?.designs.find((x) => x.id === a.design);
      if (!closed || !d) return one(not(`Not done: there is no design ${a.design} on screen.`));
      if (!d.available) return one(not(`Not done: design ${a.design} does not fit this plot.`));
      const prev = r.selected;
      r.selectDesign(a.design);
      const canUndo = () => rs().selected === a.design && prev !== null && prev !== a.design;
      return one({ text: `Design ${a.design} shown`, kind: 'done', canUndo, undo: () => canUndo() && rs().selectDesign(prev as DesignId) });
    }
    case 'compare': {
      const r = rs();
      const prev = r.compare;
      if (a.design === 'off') {
        r.setCompare(null);
        const canUndo = () => rs().compare === null && prev !== null;
        return one({ text: 'Compare off', kind: 'done', canUndo, undo: () => canUndo() && rs().setCompare(prev) });
      }
      const d = r.result?.designs.find((x) => x.id === a.design);
      if (!closed || !d || !d.available) return one(not(`Not done: design ${a.design} is not on screen.`));
      if (r.selected === a.design) return one(not(`Not done: design ${a.design} is the one shown.`));
      r.setCompare(a.design);
      const canUndo = () => rs().compare === a.design;
      return one({ text: `Comparing with design ${a.design}`, kind: 'done', canUndo, undo: () => canUndo() && rs().setCompare(prev) });
    }
    case 'view': {
      const prev = s.dimension;
      s.setDimension(a.value);
      const canUndo = () => cs().dimension === a.value && prev !== a.value;
      return one({ text: `${a.value.toUpperCase()} view`, kind: 'done', canUndo, undo: () => canUndo() && cs().setDimension(prev) });
    }
    case 'theme': {
      const prev = s.theme;
      s.setTheme(a.value);
      const canUndo = () => cs().theme === a.value && prev !== a.value;
      return one({ text: a.value === 'dark' ? 'Dark look' : 'Light look', kind: 'done', canUndo, undo: () => canUndo() && cs().setTheme(prev) });
    }
    case 'load_example':
      if (!s.site) return one(not('Not done: the map is still loading.'));
      return one({ text: 'Example plot loaded', kind: 'done', ...viaHistory(() => cs().loadCase(exampleCase(cs().inputs))) });
    case 'clear_plot':
      if (s.inputs.plot.length < 3 && !s.drawing) return one(not('Not done: there is no plot to clear.'));
      return one({ text: 'Plot cleared', kind: 'done', ...viaHistory(() => cs().clearPlot()) });
  }
}

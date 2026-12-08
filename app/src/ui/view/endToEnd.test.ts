// End to end without a browser: the example plot and three hostile inputs from SPEC section 7 go through
// resolveCase (the real road register) and evaluate (the real zone), and the panel's view-model built
// from each result has no NaN, no undefined, and totals equal to the engine's.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS, type CaseInputs, type SiteData } from '../../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../../data/parse';
import { resolveCase, resolveEdges } from '../../data/resolve';
import { evaluate, pushDesign } from '../../engine';
import type { Design, EngineResult } from '../../engine';
import { fmtInt } from '../../engine/round';
import { cornersFrom } from '../../state/plotEdits';
import { attributionFor, designSolids, envelopeSolids, focusGroundSolids, focusVolumeSolids } from '../../scene/resultSolids';
import { EXAMPLE_POINTS, exampleCase } from '../examplePlot';
import { limitsDesign, MAP_FAMILIES, resultView, trackRefusal, type ResultView } from './model';
import { RULES } from '../../rules';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

const example = exampleCase(DEFAULT_INPUTS);
const run = (inputs: CaseInputs): EngineResult => evaluate(resolveCase(inputs, site), site);

/** Every string and number reachable in the view: no NaN, no Infinity, no undefined, no "undefined" or "NaN" text. */
function assertClean(value: unknown, path = 'view'): void {
  if (value === undefined) throw new Error(`${path} is undefined`);
  if (typeof value === 'number') expect(Number.isFinite(value), `${path} = ${value}`).toBe(true);
  else if (typeof value === 'string') expect(value, path).not.toMatch(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object/);
  else if (Array.isArray(value)) value.forEach((v, i) => assertClean(v, `${path}[${i}]`));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) assertClean(v, `${path}.${k}`);
}

function assertTotals(d: Design, view: ResultView): void {
  const sum = d.floors.reduce((s, f) => s + f.area, 0);
  expect(sum).toBe(d.floorArea);
  expect(d.floors[d.floors.length - 1].runningTotal).toBe(d.floorArea);
  expect(view.floors?.total).toBe(fmtInt(d.floorArea));
  expect(view.floors?.rows[view.floors.rows.length - 1].running).toBe(fmtInt(d.floorArea));
  expect(view.headline?.figures[0].value).toBe(`${fmtInt(d.floorArea)} sq m`);
  expect(view.headline?.figures[1].value).toBe(fmtInt(d.floorsCount));
}

function checkEveryDesign(r: EngineResult): void {
  expect(r.status).toBe('ok');
  for (const d of r.designs) {
    const view = resultView(r, d);
    assertClean(view);
    if (d.available) assertTotals(d, view);
    for (const s of designSolids(d)) expect(Number.isFinite(s.base) && Number.isFinite(s.height) && s.height > s.base).toBe(true);
  }
  for (const t of [r.tracks!.tower, r.tracks!.lowrise]) for (const s of envelopeSolids(t)) expect(s.height).toBeGreaterThan(s.base);
  for (const t of [r.tracks!.tower, r.tracks!.lowrise]) {
    const attr = attributionFor(r.attributionByTrack, r.attribution, t);
    for (const f of MAP_FAMILIES) {
      for (const s of [...focusVolumeSolids(f, attr, t, r.input.floorHeight), ...focusGroundSolids(f, attr, r.designs[0])]) expect(s.height).toBeGreaterThan(s.base);
    }
  }
}

describe('example plot, end to end', () => {
  const r = run(example);

  it('evaluates with the register road and offers four designs', () => {
    expect(r.status).toBe('ok');
    expect(r.designs.filter((d) => d.available).map((d) => d.id)).toEqual(['A', 'B', 'C', 'D']);
    checkEveryDesign(r);
  });

  it('a pushed design keeps clean figures and fails a row by a stated amount', () => {
    const p = pushDesign(r, 'A', { floorsDelta: 6, plateScale: 1.1 });
    expect(p).not.toBeNull();
    const view = resultView(r, p);
    assertClean(view);
    assertTotals(p!, view);
    const failed = p!.checklist.filter((c) => c.pass === false);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.some((c) => /by|over/i.test(c.note))).toBe(true);
    expect(view.headline?.sentence).toMatch(/^Pushed past the rules: fails /);
  });

  it('shows plot 1,753.6 sq m and a cap of 14,028 = 8 x 1,753.6 rounded down (confirm review item 2)', () => {
    expect(r.plot?.area).toBe(1753.6);
    expect(r.tracks?.tower.cap).toBe(Math.floor(8 * 1753.6 + 1e-7));
    expect(r.tracks?.tower.cap).toBe(14028);
  });

  it('the summary marks only the rule the engine limit names; open space is not marked on A (confirm review item 5)', () => {
    for (const d of r.designs.filter((x) => x.available)) {
      const marked = r.rules.filter((row) => limitsDesign(row, d)).map((row) => row.ruleId);
      expect(marked, d.id).toEqual(d.limit ? r.rules.filter((row) => row.ruleId === d.limit?.ruleId).map((row) => row.ruleId) : []);
    }
    const a = r.designs.find((d) => d.id === 'A')!;
    expect(a.openProvided).toBeGreaterThan(a.openRequired);
    for (const id of ['Z-OSR', 'B-OPEN-BKK', 'B-OPEN-HR', 'B-OPEN-55']) {
      const row = r.rules.find((x) => x.ruleId === id);
      if (row) expect(limitsDesign(row, a), id).toBe(false);
    }
  });

  it('no rule source names an internal file or service id (confirm review item 5)', () => {
    for (const rule of Object.values(RULES)) {
      expect(`${rule.source.document} ${rule.source.clause}`, rule.id).not.toMatch(/\.md\b|\.json\b|BMAGI|MapServer|check \d/);
    }
  });

  it('switching to an office keeps the view clean', () => {
    checkEveryDesign(run({ ...example, buildingType: 'office' }));
  });
});

describe('hostile inputs from SPEC 7', () => {
  const roadKey = resolveEdges(example, site)[0].roadKey as string;

  it('road under 10 m: tower off with its reason, low-rise designs shown', () => {
    const r = run({ ...example, roadWidths: { [roadKey]: 8 } });
    expect(r.tracks?.tower.allowed).toBe(false);
    expect(r.tracks?.tower.reasons[0]).toMatch(/10.00 m wide/);
    const view = resultView(r, r.designs.find((d) => d.id === 'C') ?? null);
    expect(view.tracks[0].allowed).toBe(false);
    expect(view.tracks[0].facts).toEqual([]);
    expect(view.cards.filter((c) => c.available).map((c) => c.id)).toEqual(['C', 'D']);
    expect(trackRefusal(r)?.replace(/ /g, ' ')).toMatch(/^No tower: .*an 8 m road/);
    checkEveryDesign(r);
  });

  it('self-crossing outline: a plain sentence, no result', () => {
    const [a, b, c, d, e] = EXAMPLE_POINTS;
    const r = run({ ...example, plot: cornersFrom([a, c, b, d, e]) });
    expect(r.status).toBe('invalid');
    expect(r.problems.map((p) => p.code)).toContain('self-crossing');
    assertClean(r.problems);
    expect(r.designs).toEqual([]);
  });

  it('tiny plot under 100 sq m: refused with the limit', () => {
    const [cx, cy] = [EXAMPLE_POINTS.reduce((s, p) => s + p[0], 0) / 5, EXAMPLE_POINTS.reduce((s, p) => s + p[1], 0) / 5];
    const tiny = EXAMPLE_POINTS.map(([x, y]): [number, number] => [cx + (x - cx) * 0.18, cy + (y - cy) * 0.18]);
    const r = run({ ...example, plot: cornersFrom(tiny) });
    expect(r.status).toBe('invalid');
    expect(r.problems.find((p) => p.code === 'plot-too-small')?.message).toMatch(/at least 100 sq m/);
    assertClean(r.problems);
  });

  it('road width missing: the engine asks for it on the edge, so the panel can show it beside the field', () => {
    const r = run({ ...example, edges: { [example.plot[1].id]: { kind: 'road', touched: true, roadKey: 'user:x' } } });
    const missing = r.problems.find((p) => p.code === 'road-width-missing');
    expect(missing?.edgeIndex).toBe(1);
    expect(missing?.message).toBe('Enter the legal width of the road on edge 2; the city register has none.');
  });
});

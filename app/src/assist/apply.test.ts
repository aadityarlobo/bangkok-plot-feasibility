// Mocked assistant replies mapped to the stores' own actions: each line, its Undo, and the refusals.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS, type SiteData } from '../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../data/parse';
import { resolveCase } from '../data/resolve';
import { evaluate } from '../engine';
import { useCaseStore, untouchedRoadShape } from '../state/store';
import { useResultsStore } from '../state/results';
import { edgesFor } from '../state/edgeCache';
import { frameFrom, type RectFrame } from '../state/roadRect';
import { makeProjection } from '../data/geo';
import { exampleCase } from '../ui/examplePlot';
import { buildContext, MAX_CONTEXT_BYTES } from './context';
import { runActions, useAssistStore } from './state';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

const cs = () => useCaseStore.getState();
const rs = () => useResultsStore.getState();

/** The context and refs the bar would send now. */
function ctx() {
  const s = cs();
  const edges = s.inputs.plot.length >= 3 ? edgesFor(s.inputs, site) : [];
  return buildContext({ cs: s, rs: rs(), edges, siteNotes: [], themeShown: 'light' });
}

/** Runs the engine for the current inputs, as the engine bridge would. */
function evaluateNow() {
  const r = evaluate(resolveCase(cs().inputs, site), site);
  rs().applyResult(r, cs().inputs, true);
}

function loadExample() {
  cs().loadCase(exampleCase(cs().inputs));
  useCaseStore.setState({ past: [], future: [] });
  evaluateNow();
}

beforeEach(() => {
  useCaseStore.setState({ site, inputs: { ...DEFAULT_INPUTS }, draft: [], drawing: false, drawWay: 'corners', shape: null, deedArea: null, past: [], future: [], dragging: false, dimension: '3d', theme: 'system' });
  rs().clear();
  useAssistStore.setState({ pending: null, pendingSerial: 0, lines: [] });
});

describe('runActions', () => {
  it('sets settings through setSetting, with an Undo that puts the old value back', () => {
    const { lines } = runActions([{ type: 'building_type', value: 'office' }, { type: 'floor_height', metres: 3.5 }, { type: 'bonus', percent: 10, route: 'water' }], ctx().refs);
    expect(lines.map((l) => l.text)).toEqual(['Building type set to office', 'Floor-to-floor height set to 3.5 m', 'Floor area bonus set to 10%, water route']);
    expect(cs().inputs).toMatchObject({ buildingType: 'office', floorHeight: 3.5, bonusPct: 10, bonusRoute: 'water' });
    expect(lines[0].canUndo?.()).toBe(true);
    lines[0].undo?.();
    expect(cs().inputs.buildingType).toBe('condo');
    lines[2].undo?.();
    expect(cs().inputs).toMatchObject({ bonusPct: 0, bonusRoute: 'none' });
    // Changed again by hand: the old Undo no longer applies.
    cs().setSetting('floorHeight', 3.2);
    expect(lines[1].canUndo?.()).toBe(false);
  });

  it('drops anything that fails the check and reports it as not understood', () => {
    const { lines } = runActions([{ type: 'floor_height', metres: 12 }, { type: 'go_to_road', name: 'Soi 39' }, 'hello'], ctx().refs);
    expect(lines.map((l) => [l.kind, l.text])).toEqual([
      ['not', 'Not understood: a floor height of 12 m (2.8 to 4.5 m)'],
      ['not', 'Not understood: an unknown request'],
      ['not', 'Not understood: an unknown request'],
    ]);
    expect(cs().inputs.floorHeight).toBe(3.2);
  });

  it('loads the example and clears the plot through the plot history', () => {
    const { lines } = runActions([{ type: 'load_example' }], ctx().refs);
    expect(lines[0].text).toBe('Example plot loaded');
    expect(cs().inputs.plot).toHaveLength(5);
    expect(lines[0].canUndo?.()).toBe(true);
    const cleared = runActions([{ type: 'clear_plot' }], ctx().refs).lines[0];
    expect(cs().inputs.plot).toHaveLength(0);
    // The example's Undo waits until the later step is undone.
    expect(lines[0].canUndo?.()).toBe(false);
    cleared.undo?.();
    expect(cs().inputs.plot).toHaveLength(5);
    lines[0].undo?.();
    expect(cs().inputs.plot).toHaveLength(0);
    expect(runActions([{ type: 'clear_plot' }], ctx().refs).lines[0]).toMatchObject({ kind: 'not' });
  });

  it('sets the deed area, an edge and a road width by the ids in the context', () => {
    loadExample();
    const { context, refs } = ctx();
    const roads = context.roads as { id: string; name: string }[];
    expect(roads[0]).toMatchObject({ id: 'R1', name: 'Sukhumvit Soi 49', legalWidth: '15.0 m' });
    const { lines } = runActions(
      [
        { type: 'deed_area_thai', rai: 1, ngan: 0, wah: 74.4 },
        { type: 'edge_type', edge: 2, kind: 'waterway' },
        { type: 'road_width', road: 'R1', metres: 12 },
      ],
      refs,
    );
    expect(lines.map((l) => l.text)).toEqual(['Deed area set to 1 rai 0 ngan 74.4 sq wah (1,897.6 sq m)', 'Edge 2 set to waterway', 'Legal width of Sukhumvit Soi 49 set to 12.0 m']);
    expect(cs().deedArea).toBe(1897.6);
    expect(cs().inputs.edges[refs.edges[1]]).toMatchObject({ kind: 'waterway', touched: true });
    expect(cs().inputs.roadWidths[refs.roads.R1]).toBe(12);
    lines[2].undo?.();
    expect(cs().inputs.roadWidths[refs.roads.R1]).toBeUndefined();
  });

  it('refuses edges and roads the plot does not have', () => {
    loadExample();
    const { lines } = runActions([{ type: 'edge_type', edge: 9, kind: 'road' }, { type: 'road_width', road: 'R4', metres: 10 }], ctx().refs);
    expect(lines.map((l) => l.text)).toEqual(['Not done: there is no edge 9.', 'Not done: the plot does not face road R4.']);
  });

  it('chooses and compares designs that are offered', () => {
    loadExample();
    expect(rs().selected).toBe('A');
    const { lines } = runActions([{ type: 'choose_design', design: 'B' }, { type: 'compare', design: 'C' }], ctx().refs);
    expect(lines.map((l) => l.text)).toEqual(['Design B shown', 'Comparing with design C']);
    expect(rs()).toMatchObject({ selected: 'B', compare: 'C' });
    expect(runActions([{ type: 'compare', design: 'B' }], ctx().refs).lines[0].kind).toBe('not');
    lines[1].undo?.();
    expect(rs().compare).toBeNull();
    lines[0].undo?.();
    expect(rs().selected).toBe('A');
  });

  it('switches the view and the theme, and back', () => {
    const { lines } = runActions([{ type: 'view', value: '2d' }, { type: 'theme', value: 'dark' }], ctx().refs);
    expect(cs()).toMatchObject({ dimension: '2d', theme: 'dark' });
    lines[0].undo?.();
    lines[1].undo?.();
    expect(cs()).toMatchObject({ dimension: '3d', theme: 'system' });
  });

  it('reshapes a plot from the road, or starts one and fills the sides once it is placed', () => {
    // No road plot yet: switch to "From the road", and wait.
    const first = runActions([{ type: 'road_sides', frontage: 20, depth: 35 }], ctx().refs);
    expect(first.pending).toEqual({ frontage: 20, depth: 35 });
    expect(first.lines[0].kind).toBe('wait');
    expect(cs()).toMatchObject({ drawing: true, drawWay: 'road' });
    useAssistStore.setState({ pending: first.pending, pendingSerial: cs().plotSerial, lines: first.lines });

    // The user places a road plot on the map.
    const proj = makeProjection([100.576956, 13.736441]);
    const frame = frameFrom([100.576956, 13.736441], proj.toLngLat([0, 30]), proj.toLngLat([-1, 0])) as RectFrame;
    cs().makeRoadPlot(frame, 30, 30, 'r1');
    useAssistStore.getState().settlePending();
    const shape = untouchedRoadShape(cs());
    expect(shape).toMatchObject({ frontage: 20, depth: 35 });
    expect(useAssistStore.getState().lines.map((l) => l.text)).toEqual(['Frontage set to 20.0 m, depth to 35.0 m']);

    // Now the rectangle exists: a new depth reshapes it at once, and Undo steps back. (Edits of one
    // field within 1.2 s are one undo step, so time moves on first.)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5000);
    const again = runActions([{ type: 'road_sides', frontage: null, depth: 40 }], ctx().refs);
    expect(again.pending).toBeNull();
    expect(untouchedRoadShape(cs())?.depth).toBe(40);
    again.lines[0].undo?.();
    expect(untouchedRoadShape(cs())?.depth).toBe(35);
    vi.useRealTimers();
  });

  it('drops waiting sides when the drawing is cancelled', () => {
    const first = runActions([{ type: 'road_sides', frontage: 20, depth: null }], ctx().refs);
    useAssistStore.setState({ pending: first.pending, pendingSerial: cs().plotSerial, lines: first.lines });
    cs().cancelDrawing();
    useAssistStore.getState().settlePending();
    expect(useAssistStore.getState()).toMatchObject({ pending: null, lines: [] });
  });

  it('keeps the deed area for a plot that exists', () => {
    expect(runActions([{ type: 'deed_area_sqm', sqm: 800 }], ctx().refs).lines[0].text).toBe('Not done: make the plot first, then type the deed area.');
    expect(cs().deedArea).toBeNull();
  });
});

describe('buildContext', () => {
  it('holds the inputs, plot, roads, design, checks, designs and notes, under 6 KB', () => {
    loadExample();
    const { context } = ctx();
    const json = JSON.stringify(context);
    expect(new TextEncoder().encode(json).length).toBeLessThanOrEqual(MAX_CONTEXT_BYTES);
    expect(context).toMatchObject({
      inputs: { buildingType: 'condo', floorToFloorHeight: '3.2 m', view: '3d' },
      plot: { area: '1,897.6 sq m', corners: 5 },
      shownDesign: { title: 'A. Full block', figures: { 'Floor area': '14,997 sq m', Floors: '21', Checks: '9/9' } },
    });
    expect((context.checks as unknown[]).length).toBeGreaterThanOrEqual(9);
    expect((context.designs as unknown[]).length).toBe(4);
    expect(Array.isArray(context.roadNamesInSiteData)).toBe(true);
  });
});

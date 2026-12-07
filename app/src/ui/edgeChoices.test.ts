import { describe, expect, it } from 'vitest';
import { DEFAULT_INPUTS, type CaseInputs, type LngLat, type RoadFeature, type SiteData } from '../types';
import { makeProjection } from '../data/geo';
import { resolveEdges } from '../data/resolve';
import { cornersFrom } from '../state/plotEdits';
import { useCaseStore } from '../state/store';
import { autoText, edgeButtonText, edgeOptions } from './edgeChoices';

const proj = makeProjection([100.57, 13.73]);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y]);
const road: RoadFeature = { id: 'district:1', name: 'Soi Test', width: 12, surface: null, layer: 'district', register: true, lines: [[ll(-300, 0), ll(300, 0)]] };
const site: SiteData = { zone: { code: 'ย.10-4', far: 8, osr: 4, polygons: [] }, neighbours: [], roads: [road], buildings: [], stations: [] };
// The first edge runs along the road; the others face neighbours.
const plot = cornersFrom([ll(0, 7), ll(40, 7), ll(40, 47), ll(0, 47)]);
const base: CaseInputs = { ...DEFAULT_INPUTS, plot, edges: {}, roadWidths: {}, plannedWidths: {} };

describe('edge menu choices', () => {
  it('the automatic choice names what the auto rule gives, even when the edge is set by hand', () => {
    expect(resolveEdges(base, site)[0].kind).toBe('road');
    for (const kind of ['neighbour', 'waterway', 'road'] as const) {
      const inputs: CaseInputs = { ...base, edges: { [plot[0].id]: { kind, touched: true } } };
      const auto = edgeOptions(inputs, site, plot[0].id)[0];
      // It used to say "Neighbour, auto" for every hand-set edge.
      expect(auto).toMatchObject({ value: 'auto', label: 'Public road, auto' });
      expect(auto.hint).toContain('Soi Test');
    }
    expect(edgeOptions(base, site, plot[2].id)[0]).toMatchObject({ value: 'auto', label: 'Neighbour, auto', hint: 'Automatic: no road found beside this edge.' });
  });

  it('the road choice says which road it would face, or that none is in the data', () => {
    expect(edgeOptions(base, site, plot[2].id)[1]).toMatchObject({ value: 'road', label: 'Public road', hint: 'Faces Soi Test.' });
    const far: SiteData = { ...site, roads: [] };
    expect(edgeOptions(base, far, plot[2].id)[1].hint).toBe('No road in the city data here; you type its width.');
  });

  it('the button says auto or nearest only for an automatic edge', () => {
    const d = resolveEdges(base, site)[0];
    expect(edgeButtonText(d)).toBe('Public road, auto');
    expect(autoText({ kind: 'road', nearestGap: 6 })).toBe('Public road, nearest');
    const hand = resolveEdges({ ...base, edges: { [plot[0].id]: { kind: 'road', touched: true } } }, site)[0];
    expect(edgeButtonText(hand)).toBe('Public road');
  });
});

describe('setting an edge kind', () => {
  it('picking the choice already in use adds no undo step and leaves the inputs alone', () => {
    const store = useCaseStore.getState();
    store.setSite(site);
    store.loadCase(base);
    const before = useCaseStore.getState();
    useCaseStore.getState().setEdgeKind(plot[0].id, 'auto');
    expect(useCaseStore.getState().inputs).toBe(before.inputs);
    expect(useCaseStore.getState().past.length).toBe(before.past.length);
    useCaseStore.getState().setEdgeKind(plot[0].id, 'neighbour');
    useCaseStore.getState().setEdgeKind(plot[0].id, 'neighbour');
    expect(useCaseStore.getState().past.length).toBe(before.past.length + 1);
    useCaseStore.getState().setEdgeKind(plot[0].id, 'auto');
    expect(useCaseStore.getState().inputs.edges[plot[0].id]?.touched ?? false).toBe(false);
  });
});

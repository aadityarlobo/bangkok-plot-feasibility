import { describe, expect, it } from 'vitest';
import { DEFAULT_INPUTS, type CaseInputs, type Corner, type LngLat, type RoadFeature, type SiteData } from '../types';
import { makeProjection } from './geo';
import { resolveCase, resolveEdges } from './resolve';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y]);

function road(id: string, width: number | null, pts: [number, number][], register = true): RoadFeature {
  return { id, name: `name ${id}`, width, surface: null, layer: 'district', register, lines: [pts.map(([x, y]) => ll(x, y))] };
}

// Register soi along y = 0 (12 m), base-map lane along x = 50 (no width).
const site: SiteData = {
  zone: { code: 'ย.10-4', far: 8, osr: 4, polygons: [] },
  neighbours: [],
  roads: [road('district:1', 12, [[-300, 0], [300, 0]]), road('basemap:2', null, [[50, -300], [50, 300]], false)],
  buildings: [],
  stations: [],
};

// A 40 x 40 m plot: south edge 8 m from the soi centreline, east edge 2 m from the lane.
const corners: Corner[] = [
  { id: 'a', at: ll(8, 8) },
  { id: 'b', at: ll(48, 8) },
  { id: 'c', at: ll(48, 48) },
  { id: 'd', at: ll(8, 48) },
];
const base: CaseInputs = { ...DEFAULT_INPUTS, plot: corners };

describe('resolveEdges', () => {
  it('auto-detects the soi with its register width, the lane without a width, and neighbours', () => {
    const e = resolveEdges(base, site);
    expect(e.map((d) => d.kind)).toEqual(['road', 'road', 'neighbour', 'neighbour']);
    expect(e[0]).toMatchObject({ roadKey: 'district:1', width: 12, widthSource: 'register', auto: true });
    expect(e[1]).toMatchObject({ roadKey: 'basemap:2', width: null, widthSource: null, roadName: 'name basemap:2' });
    expect(e[0].length).toBeCloseTo(40, 2);
  });

  it('applies a user width to every edge on the same road', () => {
    const e = resolveEdges({ ...base, roadWidths: { 'district:1': 14 } }, site);
    expect(e[0]).toMatchObject({ width: 14, widthSource: 'user', registerWidth: 12 });
  });

  it('never auto-changes a touched edge', () => {
    const e = resolveEdges({ ...base, edges: { a: { kind: 'neighbour', touched: true } } }, site);
    expect(e[0].kind).toBe('neighbour');
  });

  it('gives a forced road edge facing no road a user key and an empty width', () => {
    const e = resolveEdges({ ...base, edges: { c: { kind: 'road', touched: true, roadKey: 'user:c' } } }, site);
    expect(e[2]).toMatchObject({ kind: 'road', roadKey: 'user:c', width: null, widthSource: null });
  });

  it('resolves a waterway with its width', () => {
    const e = resolveEdges({ ...base, edges: { d: { kind: 'waterway', touched: true, waterWidth: 12 } } }, site);
    expect(e[3]).toMatchObject({ kind: 'waterway', width: 12, widthSource: 'user', roadKey: null });
  });
});

describe('planned widths', () => {
  const soi39 = { ...road('main:5', 18.4, [[-300, 0], [300, 0]]), name: 'ถนนสุขุมวิท 39 (ซอยพร้อมพงษ์)' };
  const site39: SiteData = { ...site, roads: [soi39] };

  it('pre-fills 16 m on Sukhumvit Soi 39 from the plan', () => {
    expect(resolveEdges(base, site39)[0]).toMatchObject({ plannedWidth: 16, plannedSource: 'plan', planCode: 'ข๓๘' });
  });

  it('lets the user change or clear it', () => {
    expect(resolveEdges({ ...base, plannedWidths: { 'main:5': 20 } }, site39)[0]).toMatchObject({ plannedWidth: 20, plannedSource: 'user' });
    expect(resolveEdges({ ...base, plannedWidths: { 'main:5': 0 } }, site39)[0]).toMatchObject({ plannedWidth: null, plannedSource: 'user' });
  });

  it('leaves other roads empty', () => {
    expect(resolveEdges(base, site)[0].plannedWidth).toBeNull();
  });
});

describe('resolveCase', () => {
  it('outputs plain data in corner order', () => {
    const out = resolveCase(base, site);
    expect(out.plot).toHaveLength(4);
    expect(out.edges[0]).toEqual({ kind: 'road', roadKey: 'district:1', roadName: 'name district:1', width: 12, widthSource: 'register', plannedWidth: null });
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  it('returns no edges for an open outline', () => {
    expect(resolveCase({ ...base, plot: corners.slice(0, 2) }, site).edges).toEqual([]);
  });
});

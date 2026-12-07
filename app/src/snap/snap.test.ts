// Rules and priorities of snapPoint and outlineOfBuildingAt, on small synthetic sites laid out in metres.
// The site sits at 100.5 E, 13.7 N; antimeridian and poles need no handling (one Bangkok zone), so none is tested.

import { describe, expect, it } from 'vitest';
import type { BuildingFeature, LngLat, RoadFeature, ZoneFeature } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { buildSnapIndex, outlineOfBuildingAt, snapPoint, type SnapIndex } from './snap';

const ORIGIN: LngLat = [100.5, 13.7];
const proj = makeProjection(ORIGIN);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y]);
const xy = (p: LngLat): XY => proj.toXY(p);

// Zone centred on the origin, so the index uses the same projection as the tests.
const zone: ZoneFeature = {
  code: 'test',
  far: 8,
  osr: 4,
  polygons: [[[ll(-500, -500), ll(500, -500), ll(500, 500), ll(-500, 500), ll(-500, -500)]]],
};

const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)];

function building(id: number, rings: LngLat[][]): BuildingFeature {
  return { id, h: 10, rings };
}

function road(id: string, name: string | null, width: number | null, line: [number, number][]): RoadFeature {
  return { id, name, width, surface: null, layer: 'district', register: width !== null, lines: [line.map(([x, y]) => ll(x, y))] };
}

function index(opts: { buildings?: BuildingFeature[]; roads?: RoadFeature[]; roadAreas?: LngLat[][][] }): SnapIndex {
  return buildSnapIndex({ zone, roads: opts.roads ?? [], buildings: opts.buildings ?? [] }, opts.roadAreas ?? []);
}

function near(at: LngLat, x: number, y: number, eps = 1e-6): void {
  const [ax, ay] = xy(at);
  expect(Math.hypot(ax - x, ay - y)).toBeLessThan(eps);
}

const T = 3;

describe('survey corners and edges', () => {
  const ix = index({ buildings: [building(1, [rect(0, 0, 20, 10)])] });

  it('snaps to a building corner within 60% of the tolerance', () => {
    const r = snapPoint(ix, ll(20 + 1.2, 10 + 1.2), T); // 1.70 m < 1.8 m
    expect(r?.kind).toBe('building-corner');
    expect(r?.label).toBe('Building corner');
    near(r!.at, 20, 10);
    expect(r!.distance).toBeCloseTo(Math.hypot(1.2, 1.2), 6);
  });

  it('falls back to an edge when the corner is beyond 60% of the tolerance', () => {
    const r = snapPoint(ix, ll(17, 10 + 1.9), T); // corner 3.5 m away, edge 1.9 m
    expect(r?.kind).toBe('building-edge');
    near(r!.at, 17, 10);
  });

  it('snaps just inside the tolerance and not just outside it', () => {
    expect(snapPoint(ix, ll(10, 10 + 2.99), T)?.kind).toBe('building-edge');
    expect(snapPoint(ix, ll(10, 10 + 3.01), T)).toBeNull();
  });

  it('returns null when nothing is near, and for a zero tolerance', () => {
    expect(snapPoint(ix, ll(200, 200), T)).toBeNull();
    expect(snapPoint(ix, ll(10, 10.1), 0)).toBeNull();
  });
});

describe('priorities', () => {
  // A road surface whose top edge runs along y = 0; a building whose corner sits at (30, 1).
  const ix = index({
    buildings: [building(1, [rect(30, 1, 50, 20)])],
    roadAreas: [[rect(-100, -20, 100, 0)]],
    roads: [road('r1', 'Soi Test', null, [[-100, -10], [100, -10]])],
  });

  it('a corner within 60% beats a nearer road edge', () => {
    const r = snapPoint(ix, ll(30, 0.2), T); // road edge 0.2 m, building corner 0.8 m
    expect(r?.kind).toBe('building-corner');
    near(r!.at, 30, 1);
  });

  it('a road edge beats a nearer building edge', () => {
    const r = snapPoint(ix, ll(40, 2.4), T); // building edge 1.4 m, road edge 2.4 m
    expect(r?.kind).toBe('road-edge');
    near(r!.at, 40, 0);
  });

  it('names the road on a road edge label', () => {
    expect(snapPoint(ix, ll(0, 0.5), T)?.label).toBe('Road edge, Soi Test');
  });

  it('a road-surface corner snaps as a road corner', () => {
    const r = snapPoint(ix, ll(100.5, 0.5), T);
    expect(r?.kind).toBe('road-edge');
    expect(r?.label).toMatch(/^Road corner/);
    near(r!.at, 100, 0);
  });
});

describe('legal road line', () => {
  const ix = index({
    roads: [road('a', 'Sukhumvit Soi 49', 20, [[-200, 0], [200, 0]]), road('b', 'No width', null, [[-200, 100], [200, 100]])],
  });

  it('snaps to the centreline offset by half the legal width', () => {
    const r = snapPoint(ix, ll(0, 11), T);
    expect(r?.kind).toBe('road-line');
    near(r!.at, 0, 10);
    expect(r?.label).toBe('Legal road line, Sukhumvit Soi 49 (20 m reserve)');
    near(snapPoint(ix, ll(0, -8.5), T)!.at, 0, -10);
  });

  it('a road with no legal width has no legal line', () => {
    for (const y of [90, 95, 100, 105, 110]) expect(snapPoint(ix, ll(0, y), T)).toBeNull();
  });

  it('drops the part of an offset line that falls inside the reserve at a bend', () => {
    const bend = index({ roads: [road('c', 'Bend', 20, [[-100, 0], [0, 0], [0, 100]])] });
    // (-5, 10) lies on the offset of the first leg but only 5 m from the second leg's centreline.
    const r = snapPoint(bend, ll(-5, 10.5), 1);
    expect(r === null || Math.hypot(xy(r.at)[0] + 5, xy(r.at)[1] - 10) > 0.01).toBe(true);
  });
});

describe('plot corners', () => {
  const ix = index({});
  const ring = [ll(0, 0), ll(30, 0), ll(30, 30)];

  it('closes onto the first corner, exactly', () => {
    const r = snapPoint(ix, ll(0.6, 0.8), T, { ring });
    expect(r?.kind).toBe('plot-corner');
    expect(r?.label).toBe('First corner, closes the plot');
    expect(r?.at).toEqual(ring[0]);
  });

  it('never snaps back onto the corner just placed', () => {
    const r = snapPoint(ix, ll(30.3, 30.3), T, { ring });
    expect(r?.kind).not.toBe('plot-corner');
  });

  it('dragging skips the moving corner and its neighbours', () => {
    const square = [ll(0, 0), ll(30, 0), ll(30, 30), ll(0, 30)];
    expect(snapPoint(ix, ll(30.5, 0.5), T, { ring: square, movingIndex: 0 })?.kind).not.toBe('plot-corner');
    const r = snapPoint(ix, ll(30.5, 30.5), T, { ring: square, movingIndex: 0 });
    expect(r?.kind).toBe('plot-corner');
    expect(r?.label).toBe('Plot corner 3');
  });
});

describe('right-angle and straight-line guides', () => {
  const ring = [ll(0, 0), ll(20, 0)];

  it('gives the right angle with the previous edge when nothing is surveyed nearby', () => {
    const r = snapPoint(index({}), ll(20.8, 15), T, { ring });
    expect(r?.kind).toBe('right-angle');
    expect(r?.label).toBe('Right angle');
    near(r!.at, 20, 15);
  });

  it('continues the previous edge in a straight line, but never doubles back', () => {
    const r = snapPoint(index({}), ll(35, 0.8), T, { ring });
    expect(r?.label).toBe('Straight line');
    near(r!.at, 35, 0);
    expect(snapPoint(index({}), ll(10, 0.8), T, { ring })).toBeNull();
  });

  it('is switched off by a survey edge within half the tolerance', () => {
    const ix = index({ buildings: [building(1, [rect(21, -50, 60, 50)])] });
    const r = snapPoint(ix, ll(20.8, 15), T, { ring }); // building edge x = 21 is 0.2 m away
    expect(r?.kind).toBe('building-edge');
    near(r!.at, 21, 15);
  });

  it('slides along a survey edge to the right-angle point when that stays within tolerance', () => {
    const ix = index({ roadAreas: [[rect(-100, 17, 100, 40)]] });
    const r = snapPoint(ix, ll(20.8, 15), T, { ring }); // road edge y = 17 is 2 m away: more than T / 2
    expect(r?.kind).toBe('right-angle');
    expect(r?.label).toBe('Right angle on road edge');
    near(r!.at, 20, 17);
    expect(r!.distance).toBeCloseTo(Math.hypot(0.8, 2), 6);
  });

  it('crosses the guides from both sides to square the last corner of a rectangle', () => {
    const r = snapPoint(index({}), ll(0.7, 20.9), T, { ring: [ll(0, 0), ll(30, 0), ll(30, 20)] });
    expect(r?.label).toBe('Right angle on both sides');
    near(r!.at, 0, 20);
  });

  it('needs two corners besides the moving one', () => {
    expect(snapPoint(index({}), ll(20.8, 15), T, { ring: [ll(0, 0)] })).toBeNull();
  });
});

describe('determinism and bounds', () => {
  const ix = index({
    buildings: [building(1, [rect(0, 0, 20, 10)]), building(2, [rect(20, 0, 40, 10)])],
    roadAreas: [[rect(-50, -15, 90, -3)]],
    roads: [road('a', 'A', 12, [[-50, -9], [90, -9]])],
  });

  it('never returns a point farther than the tolerance, and repeats itself', () => {
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2000; i++) {
      const raw = ll(-60 + rand() * 160, -30 + rand() * 50);
      const ring = i % 2 ? [ll(-30, 15), ll(10, 15)] : undefined;
      const a = snapPoint(ix, raw, T, ring ? { ring } : undefined);
      const b = snapPoint(ix, raw, T, ring ? { ring } : undefined);
      expect(a).toEqual(b);
      if (a) {
        const [px, py] = xy(raw);
        const [qx, qy] = xy(a.at);
        expect(Math.hypot(px - qx, py - qy)).toBeLessThanOrEqual(T);
        expect(a.distance).toBeLessThanOrEqual(T);
      }
    }
  });
});

describe('outlineOfBuildingAt', () => {
  // A 20 x 10 m outline with extra points on straight runs and a 0.2 m wiggle, plus a building with a courtyard.
  const wiggly: LngLat[] = [ll(0, 0), ll(5, 0), ll(10, 0.2), ll(15, 0), ll(20, 0), ll(20, 5), ll(20, 10), ll(10, 10), ll(0, 10), ll(0, 0)];
  const ix = index({
    buildings: [building(1, [wiggly]), building(2, [rect(100, 0, 140, 40), rect(110, 10, 130, 30)]), building(3, [rect(2, 2, 6, 6)])],
  });

  it('returns the survey outline simplified to its corners', () => {
    const out = outlineOfBuildingAt(ix, ll(15, 7));
    expect(out).toHaveLength(4);
    const corners = out!.map(xy).map(([x, y]) => [Math.round(x), Math.round(y)]);
    expect(corners).toEqual([
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ]);
    expect(out![1]).toEqual(wiggly[4]); // exact survey vertex
  });

  it('picks the smallest building when outlines overlap', () => {
    expect(outlineOfBuildingAt(ix, ll(4, 4))?.map(xy).map(([x, y]) => [Math.round(x), Math.round(y)])).toEqual([
      [2, 2],
      [6, 2],
      [6, 6],
      [2, 6],
    ]);
  });

  it('returns null off any building and inside a courtyard', () => {
    expect(outlineOfBuildingAt(ix, ll(50, 50))).toBeNull();
    expect(outlineOfBuildingAt(ix, ll(120, 20))).toBeNull();
    expect(outlineOfBuildingAt(ix, ll(105, 20))).toHaveLength(4);
  });
});

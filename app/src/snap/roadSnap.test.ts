// Rules R1 to R4 of "From the road" (snapToRoad, roadTrack, followRoad) on small synthetic sites in metres,
// and the English road names in snap labels.

import { describe, expect, it } from 'vitest';
import type { LngLat, RoadFeature, ZoneFeature } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { buildSnapIndex, followRoad, roadTrack, snapPoint, snapToRoad, type RoadStart } from './snap';

const ORIGIN: LngLat = [100.5, 13.7];
const proj = makeProjection(ORIGIN);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y]);
const xy = (p: LngLat): XY => proj.toXY(p);
const zone: ZoneFeature = { code: 'test', far: 8, osr: 4, polygons: [[[ll(-500, -500), ll(500, -500), ll(500, 500), ll(-500, 500), ll(-500, -500)]]] };

function road(id: string, name: string | null, width: number | null, line: [number, number][]): RoadFeature {
  return { id, name, width, surface: null, layer: 'district', register: width !== null, lines: [line.map(([x, y]) => ll(x, y))] };
}
const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)];

// A 15 m register soi running north along x = 0, with its carriageway surface 8 m wide (x from -4 to 4);
// an unregistered lane with no legal width running east along y = 100, surface 6 m wide (y from 97 to 103).
const soi = road('main:1', 'ถนนสุขุมวิท 49 (ซอยกลาง)', 15, [[0, -300], [0, 300]]);
const lane = road('osm:2', 'ซอยทองหล่อ 9', null, [[20, 100], [300, 100]]);
const surfaces = [[rect(-4, -300, 4, 300)], [rect(20, 97, 300, 103)]];
const ix = buildSnapIndex({ zone, roads: [soi, lane], buildings: [] }, surfaces);

describe('snapToRoad (R1, R2)', () => {
  it('a road with a legal width: the start goes to the legal road line, not the kerb', () => {
    const s = snapToRoad(ix, ll(-5, 10), 8) as RoadStart;
    expect(s.kind).toBe('road-line');
    expect(s.road).toBe(soi);
    expect(xy(s.at)[0]).toBeCloseTo(-7.5, 6);
    expect(s.label).toBe('Legal road line, Sukhumvit Soi 49 (15 m reserve)');
  });

  it('a road without a legal width: the start goes to the surveyed surface edge', () => {
    const s = snapToRoad(ix, ll(150, 95), 8) as RoadStart;
    expect(s.kind).toBe('road-edge');
    expect(s.road).toBe(lane);
    expect(xy(s.at)[1]).toBeCloseTo(97, 6);
    expect(s.label).toBe('Road edge, Thong Lo Soi 9');
  });

  it('nothing within reach: null (the tool then says "Start on a road edge")', () => {
    expect(snapToRoad(ix, ll(-60, 10), 8)).toBeNull();
    expect(snapToRoad(ix, ll(-5, 10), 0)).toBeNull();
  });

  it('a point inside the reserve snaps to the nearer legal line', () => {
    const s = snapToRoad(ix, ll(2, 10), 8) as RoadStart;
    expect(xy(s.at)[0]).toBeCloseTo(7.5, 6);
  });
});

describe('following the road (R3, R4)', () => {
  it('keeps to the same line on the same side, wherever the pointer goes', () => {
    const t = roadTrack(ix, snapToRoad(ix, ll(-8, 0), 8) as RoadStart);
    for (const p of [ll(-8, 40), ll(-60, 40), ll(30, 40), ll(6, 40)]) {
      const [x, y] = xy(followRoad(t, p).at);
      expect(x).toBeCloseTo(-7.5, 6);
      expect(y).toBeCloseTo(40, 6);
    }
    expect(followRoad(t, ll(-30, 40)).bend).toBe(false);
  });

  it('points inward, away from the road', () => {
    const t = roadTrack(ix, snapToRoad(ix, ll(-8, 0), 8) as RoadStart);
    expect(xy(t.inward)[0]).toBeCloseTo(-8.5, 6);
  });

  it('says when the road bends between the two points', () => {
    const bent = road('main:3', 'Bent', 10, [[0, 0], [0, 50], [20, 100]]);
    const b = buildSnapIndex({ zone, roads: [bent], buildings: [] }, []);
    const t = roadTrack(b, snapToRoad(b, ll(-6, 10), 8) as RoadStart);
    expect(followRoad(t, ll(-6, 40)).bend).toBe(false);
    expect(followRoad(t, ll(12, 95)).bend).toBe(true);
  });

  it('a surface edge track follows that road only', () => {
    const t = roadTrack(ix, snapToRoad(ix, ll(100, 95), 8) as RoadStart);
    const [x, y] = xy(followRoad(t, ll(160, 60)).at);
    expect(y).toBeCloseTo(97, 6);
    expect(x).toBeCloseTo(160, 6);
  });
});

describe('labels', () => {
  it('corner snapping names roads in English where the app does', () => {
    const r = snapPoint(ix, ll(-7, 10), 3);
    expect(r?.label).toBe('Legal road line, Sukhumvit Soi 49 (15 m reserve)');
  });
});

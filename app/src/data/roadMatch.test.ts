import { describe, expect, it } from 'vitest';
import type { LngLat, RoadFeature } from '../types';
import { makeProjection, type XY } from './geo';
import { autoMatch, nearestRoad, prepareRoads } from './roadMatch';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y] as XY);

function road(id: string, width: number | null, pts: [number, number][], extra: Partial<RoadFeature> = {}): RoadFeature {
  return { id, name: id, width, surface: null, layer: 'district', register: true, lines: [pts.map(([x, y]) => ll(x, y))], ...extra };
}

// A 12 m soi running east along y = 0.
const soi = road('district:1', 12, [[-200, 0], [200, 0]]);
const index = prepareRoads([soi], origin);

describe('auto road detection', () => {
  it('matches an edge parallel to the road within 4 m plus half the width', () => {
    // midpoint 9.9 m from the centreline: reach is 4 + 6 = 10 m
    const m = autoMatch(index, ll(-20, 9.9), ll(20, 9.9));
    expect(m?.road.id).toBe('district:1');
    expect(m?.distance).toBeCloseTo(9.9, 3);
  });

  it('does not match just beyond the reach', () => {
    expect(autoMatch(index, ll(-20, 10.1), ll(20, 10.1))).toBeNull();
  });

  it('matches at 30 degrees but not at 31', () => {
    const at = (deg: number) => {
      const r = (deg * Math.PI) / 180;
      const h = 15;
      return autoMatch(index, ll(-h * Math.cos(r), 8 - h * Math.sin(r)), ll(h * Math.cos(r), 8 + h * Math.sin(r)));
    };
    expect(at(29.9)).not.toBeNull();
    expect(at(31)).toBeNull();
  });

  it('treats a side edge (perpendicular to the road) as a neighbour', () => {
    expect(autoMatch(index, ll(0, 7), ll(0, 47))).toBeNull();
  });

  it('uses the surface width when the register has no legal width, else 4 m only', () => {
    const noLegal = road('district:2', null, [[-200, 0], [200, 0]], { surface: 8 });
    const bare = road('basemap:3', null, [[-200, 0], [200, 0]], { register: false });
    expect(autoMatch(prepareRoads([noLegal], origin), ll(-20, 7.5), ll(20, 7.5))).not.toBeNull();
    expect(autoMatch(prepareRoads([bare], origin), ll(-20, 4.5), ll(20, 4.5))).toBeNull();
    expect(autoMatch(prepareRoads([bare], origin), ll(-20, 3.5), ll(20, 3.5))).not.toBeNull();
  });

  it('prefers the register line over a base-map line along the same street', () => {
    const dup = road('basemap:9', null, [[-200, 0.5], [200, 0.5]], { register: false });
    const m = autoMatch(prepareRoads([dup, soi], origin), ll(-20, 3), ll(20, 3));
    expect(m?.road.id).toBe('district:1');
  });

  it('uses the direction of the segment nearest the midpoint on a bent road', () => {
    const bent = road('district:4', 10, [[-200, 0], [0, 0], [0, 200]]);
    const idx = prepareRoads([bent], origin);
    // An edge along the north-running leg
    expect(autoMatch(idx, ll(7, 80), ll(7, 120))?.road.id).toBe('district:4');
    // The same edge rotated east does not run along that leg
    expect(autoMatch(idx, ll(-13, 100), ll(27, 100))).toBeNull();
  });
});

describe('nearest road for a forced road edge', () => {
  it('finds a parallel road beyond the auto reach', () => {
    expect(nearestRoad(index, ll(-20, 30), ll(20, 30))?.road.id).toBe('district:1');
  });

  it('returns null when nothing is within range', () => {
    expect(nearestRoad(index, ll(-20, 300), ll(20, 300))).toBeNull();
  });
});

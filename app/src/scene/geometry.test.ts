import { describe, expect, it } from 'vitest';
import type { LngLat } from '../types';
import { lngLatArea, makeProjection } from '../data/geo';
import { bearingFromRoad, insetMulti, linesOutsideCircle, orbitCentre, ringCircle, stackEdges } from './geometry';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const rect = (w: number, h: number, cw = true): LngLat[] => {
  const r: LngLat[] = [proj.toLngLat([0, 0]), proj.toLngLat([w, 0]), proj.toLngLat([w, h]), proj.toLngLat([0, h])];
  return cw ? r.reverse() : r;
};

describe('insetMulti', () => {
  it('shrinks a plate by the offset on every side, whatever its winding', () => {
    for (const cw of [true, false]) {
      const [[outer]] = insetMulti([[rect(20, 10, cw)]], 0.05);
      expect(lngLatArea(outer)).toBeCloseTo(19.9 * 9.9, 1);
    }
  });

  it('grows holes, so the solid around them shrinks', () => {
    const hole = rect(4, 4).map((p): LngLat => [p[0] + 1e-5, p[1] + 1e-5]);
    const [[, inner]] = insetMulti([[rect(20, 10), hole]], 0.05);
    expect(lngLatArea(inner)).toBeCloseTo(4.1 * 4.1, 1);
  });
});

describe('stackEdges', () => {
  it('draws a run of identical slices as one block and a step where the shape changes', () => {
    const big = [[rect(20, 10)]];
    const small = [[rect(10, 10)]];
    const levels = [
      { polygons: big, base: 0, top: 3 },
      { polygons: big, base: 3, top: 6 },
      { polygons: small, base: 6, top: 9 },
    ];
    const segs = stackEdges(levels);
    // Two blocks, each: 4 bottom + 4 top + 4 uprights.
    expect(segs.length).toBe(24);
    expect(Math.max(...segs.map((s) => s.b[2]))).toBe(9);
    expect(segs.some((s) => s.a[2] === 3 && s.b[2] === 3)).toBe(false);
  });
});

describe('labels around the plot', () => {
  it('cuts a line where it enters the circle and keeps the parts outside', () => {
    const line: LngLat[] = [proj.toLngLat([-100, 0]), proj.toLngLat([100, 0])];
    const parts = linesOutsideCircle([line], origin, 30);
    expect(parts.length).toBe(2);
    const ends = parts.map((p) => proj.toXY(p[p.length - 1])[0]);
    expect(ends[0]).toBeCloseTo(-30, 3);
    expect(proj.toXY(parts[1][0])[0]).toBeCloseTo(30, 3);
  });

  it('drops a line wholly inside and keeps one wholly outside', () => {
    expect(linesOutsideCircle([[proj.toLngLat([-5, 0]), proj.toLngLat([5, 0])]], origin, 30)).toEqual([]);
    expect(linesOutsideCircle([[proj.toLngLat([-100, 50]), proj.toLngLat([100, 50])]], origin, 30).length).toBe(1);
  });

  it('measures the plot circle', () => {
    const c = ringCircle(rect(20, 10));
    expect(c.radius).toBeCloseTo(Math.hypot(10, 5), 1);
  });
});

describe('bearingFromRoad', () => {
  it('looks from the road into the plot, turned a little', () => {
    // A plot whose road edge is its south edge: look north, then turn.
    const ring = rect(20, 10, false);
    expect(bearingFromRoad(ring, [0], 0)).toBeCloseTo(0, 6);
    expect(bearingFromRoad(ring, [0], -28)).toBeCloseTo(-28, 6);
    // East edge on the road: look west.
    expect(bearingFromRoad(ring, [1], 0)).toBeCloseTo(-90, 6);
    expect(bearingFromRoad(rect(20, 10, true), [1], 0)).toBeCloseTo(-90, 6);
    expect(bearingFromRoad(rect(20, 10, true), [3], 0)).toBeCloseTo(90, 6);
    expect(bearingFromRoad(ring, [])).toBeNull();
  });
});

describe('orbitCentre', () => {
  const target: LngLat = [100.57, 13.73];
  const proj = makeProjection(target);
  it('keeps the plot on the same spot of the screen while the view turns', () => {
    // The centre 100 m north of the plot, facing north: the plot sits below the centre on screen.
    const centre = proj.toLngLat([0, 100]);
    // Facing east, the plot must still sit below the centre: the centre is now 100 m east of it.
    const [x, y] = proj.toXY(orbitCentre(centre, target, 0, 90));
    expect(x).toBeCloseTo(100, 3);
    expect(y).toBeCloseTo(0, 3);
  });
  it('goes all the way round', () => {
    const centre = proj.toLngLat([30, -40]);
    let c = centre;
    for (let b = 0; b < 360; b += 15) c = orbitCentre(c, target, b, b + 15);
    const [x, y] = proj.toXY(c);
    expect(x).toBeCloseTo(30, 3);
    expect(y).toBeCloseTo(-40, 3);
  });
});

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { LngLat } from '../types';
import { lineAngle, lngLatArea, makeProjection, pointInRing, radiiAt, ringSelfCrosses, signedArea } from './geo';

// Exact area of a latitude-longitude quadrilateral on the WGS84 ellipsoid (authalic formula),
// an independent reference for the flat projection.
function ellipsoidQuadArea(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const e = Math.sqrt(e2);
  const q = (lat: number) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return s / (1 - e2 * s * s) + (1 / (2 * e)) * Math.log((1 + e * s) / (1 - e * s));
  };
  return ((a * a * (1 - e2)) / 2) * (((lng2 - lng1) * Math.PI) / 180) * (q(lat2) - q(lat1));
}

describe('radii of curvature', () => {
  it('matches published WGS84 values at the equator', () => {
    const r = radiiAt(0);
    expect(r.primeVertical).toBeCloseTo(6378137, 3);
    expect(r.meridian).toBeCloseTo(6335439.327, 2);
  });
});

describe('local projection', () => {
  it('gives the ellipsoidal area of a 1 km cell at Sukhumvit within 0.01%', () => {
    const lng1 = 100.565;
    const lat1 = 13.73;
    const d = 0.009;
    const ring: LngLat[] = [
      [lng1, lat1],
      [lng1 + d, lat1],
      [lng1 + d, lat1 + d],
      [lng1, lat1 + d],
    ];
    const exact = ellipsoidQuadArea(lng1, lat1, lng1 + d, lat1 + d);
    expect(Math.abs(lngLatArea(ring) - exact) / exact).toBeLessThan(1e-4);
  });

  it('measures one degree of latitude at 13.7 N as about 110.6 km, not the spherical 111.2 km', () => {
    const p = makeProjection([100.57, 13.7]);
    const [, y] = p.toXY([100.57, 14.2]);
    expect(y * 2).toBeGreaterThan(110_550);
    expect(y * 2).toBeLessThan(110_700);
  });

  it('round-trips points', () => {
    const p = makeProjection([100.57, 13.73]);
    fc.assert(
      fc.property(fc.double({ min: -0.05, max: 0.05, noNaN: true }), fc.double({ min: -0.05, max: 0.05, noNaN: true }), (dx, dy) => {
        const q: LngLat = [100.57 + dx, 13.73 + dy];
        const back = p.toLngLat(p.toXY(q));
        expect(back[0]).toBeCloseTo(q[0], 10);
        expect(back[1]).toBeCloseTo(q[1], 10);
      }),
    );
  });
});

describe('planar helpers', () => {
  it('signs area by winding', () => {
    expect(signedArea([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(100);
    expect(signedArea([[0, 0], [0, 10], [10, 10], [10, 0]])).toBe(-100);
  });

  it('detects a bow tie but not a dented ring', () => {
    expect(ringSelfCrosses([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(true);
    expect(ringSelfCrosses([[0, 0], [10, 0], [10, 10], [5, 4], [0, 10]])).toBe(false);
  });

  it('measures undirected angles', () => {
    expect(lineAngle([1, 0], [-1, 0])).toBeCloseTo(0);
    expect(lineAngle([1, 0], [0, 1])).toBeCloseTo(90);
    expect(lineAngle([1, 0], [1, 1])).toBeCloseTo(45);
  });

  it('tests points in rings', () => {
    const ring: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(pointInRing([5, 5], ring)).toBe(true);
    expect(pointInRing([15, 5], ring)).toBe(false);
  });
});

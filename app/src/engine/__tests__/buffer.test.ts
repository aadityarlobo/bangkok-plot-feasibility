// Buffer accuracy (SPEC 15.D, 15.E): area error under 0.1% and never a point left closer than r.

import { describe, expect, it } from 'vitest';
import { disk, polylineBufferParts, sector } from '../buffer';
import { difference, union } from '../clip';
import { mpolyArea, pointSegDist, ringSignedArea } from '../geom';
import type { Pt } from '../geom';
import { erode, openPlate } from '../morph';

describe('buffers', () => {
  it('a disk and a sector are within 0.1% of the circle area and contain the circle', () => {
    for (const r of [1, 6, 20, 140]) {
      const d = ringSignedArea(disk([3, 4], r)) / (Math.PI * r * r) - 1;
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThan(0.001);
      // A quarter sector from east to north.
      const q = ringSignedArea(sector([0, 0], r, [1, 0], [0, 1])) / ((Math.PI * r * r) / 4) - 1;
      expect(q).toBeGreaterThan(0);
      expect(q).toBeLessThan(0.001);
    }
  });

  it('an L-shaped polyline buffer is within 0.1% of its exact area', () => {
    const r = 10;
    const pts: Pt[] = [
      [0, 0],
      [100, 0],
      [100, 80],
    ];
    const area = mpolyArea(union(polylineBufferParts(pts, r, null)));
    // Two 2r-wide strips overlapping in an r x r square, the outer quarter disk at the bend, two half disks at the ends.
    const exact = 2 * r * 100 + 2 * r * 80 - r * r + (Math.PI * r * r) / 4 + Math.PI * r * r;
    expect(Math.abs(area / exact - 1)).toBeLessThan(0.001);
  });

  it('subtracting a buffer leaves no point closer than r to the line', () => {
    const r = 7;
    const line: Pt[] = [
      [0, 0],
      [30, 5],
      [60, -3],
    ];
    const square = [[[[-20, -40], [80, -40], [80, 40], [-20, 40]] as Pt[]]];
    const left = difference(square, polylineBufferParts(line, r, null));
    for (const poly of left) {
      for (const ring of poly) {
        for (const v of ring) {
          const d = Math.min(pointSegDist(v, line[0], line[1]), pointSegDist(v, line[1], line[2]));
          expect(d).toBeGreaterThan(r - 0.002);
        }
      }
    }
  });

  it('the low-rise opening (DECISIONS 62) keeps a 6 m tongue and removes a 3.9 m one', () => {
    const tongue = (w: number): Pt[][] => [
      [
        [0, 0],
        [30, 0],
        [30, 30],
        [15 + w / 2, 30],
        [15 + w / 2, 50],
        [15 - w / 2, 50],
        [15 - w / 2, 30],
        [0, 30],
      ],
    ];
    // 900 sq m square plus a 6 x 20 = 120 sq m tongue, kept whole.
    expect(Math.abs(mpolyArea(openPlate([tongue(6)], 2)) - 1020)).toBeLessThan(1);
    // A 3.9 x 20 tongue is narrower than 4 m and goes; the square stays.
    expect(Math.abs(mpolyArea(openPlate([tongue(3.9)], 2)) - 900)).toBeLessThan(10);
  });

  it('opening removes parts narrower than 8 m and keeps square corners', () => {
    // A 30 x 30 square with a 6 m wide, 20 m long tongue.
    const shape: Pt[][] = [
      [
        [0, 0],
        [30, 0],
        [30, 30],
        [18, 30],
        [18, 50],
        [12, 50],
        [12, 30],
        [0, 30],
      ],
    ];
    const opened = openPlate([shape]);
    expect(Math.abs(mpolyArea(opened) - 900)).toBeLessThan(25);
    // Square corners survive (mitred growth).
    const corners = opened[0][0].filter((v) => (Math.abs(v[0]) < 0.01 || Math.abs(v[0] - 30) < 0.01) && (Math.abs(v[1]) < 0.01));
    expect(corners.length).toBe(2);
  });

  it('erosion of a convex plate by d shrinks each side by d', () => {
    const sq: Pt[][] = [
      [
        [0, 0],
        [40, 0],
        [40, 20],
        [0, 20],
      ],
    ];
    expect(mpolyArea(erode(sq, 2))).toBeCloseTo(36 * 16, 6);
  });
});

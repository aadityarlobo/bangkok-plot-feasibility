import { describe, expect, it } from 'vitest';
import { signedArea, type XY } from '../data/geo';
import { centroid, lengthMismatch, MAX_ROAD_TURN_DEG, outlineProblem, paperToMetres, placeShape, rotate, scaleMismatch } from './geometry';

// A 20 x 40 m plot drawn at 10 px a metre, road along the top edge on the paper (y down), north up.
const PAPER: XY[] = [
  [100, 100],
  [300, 100],
  [300, 500],
  [100, 500],
];

const near = (a: XY, b: XY, eps = 1e-6) => {
  expect(a[0]).toBeCloseTo(b[0], -Math.log10(eps));
  expect(a[1]).toBeCloseTo(b[1], -Math.log10(eps));
};

describe('paperToMetres', () => {
  it('turns y up, scales to the deed area, centres and puts the road edge first', () => {
    const s = paperToMetres(PAPER, 800, 0, 0);
    expect(s).not.toBeNull();
    const pts = s!.points;
    expect(signedArea(pts)).toBeCloseTo(800, 6);
    near(centroid(pts), [0, 0]);
    // The paper order was clockwise once y is up, so it is reversed; the road (top) edge is first.
    expect(s!.roadFirst).toBe(true);
    const [a, b] = pts;
    expect(a[1]).toBeCloseTo(20, 6);
    expect(b[1]).toBeCloseTo(20, 6);
    expect(Math.abs(a[0] - b[0])).toBeCloseTo(20, 6);
  });

  it('scales a drawing to the deed area whatever its pixel size', () => {
    const big = PAPER.map(([x, y]) => [x * 3.7, y * 3.7] as XY);
    const s = paperToMetres(big, 1600, 0, null)!;
    expect(signedArea(s.points)).toBeCloseTo(1600, 6);
    expect(s.roadFirst).toBe(false);
  });

  it('turns a drawing whose north arrow points right so north is up', () => {
    // North arrow 90 degrees clockwise (pointing right): the paper's right is north.
    const s = paperToMetres(PAPER, 800, 90, 0)!;
    // The top edge on the paper is its west side, so after turning the road edge runs north-south at x = -20.
    const [a, b] = s.points;
    expect(a[0]).toBeCloseTo(-20, 6);
    expect(b[0]).toBeCloseTo(-20, 6);
  });

  it('keeps the road edge when the order is reversed', () => {
    // Road on the right edge on the paper: corner 1 to corner 2.
    const s = paperToMetres(PAPER, 800, 0, 1)!;
    const [a, b] = s.points;
    expect(a[0]).toBeCloseTo(10, 6);
    expect(b[0]).toBeCloseTo(10, 6);
  });

  it('refuses fewer than 3 corners or no area', () => {
    expect(paperToMetres(PAPER.slice(0, 2), 800, 0, null)).toBeNull();
    expect(paperToMetres(PAPER, 0, 0, null)).toBeNull();
    expect(paperToMetres([[0, 0], [1, 1], [2, 2]], 100, 0, null)).toBeNull();
  });
});

describe('outline checks', () => {
  it('finds a crossing outline and too few corners', () => {
    expect(outlineProblem(PAPER)).toBeNull();
    expect(outlineProblem([PAPER[0], PAPER[2], PAPER[1], PAPER[3]])).toBe('crosses');
    expect(outlineProblem(PAPER.slice(0, 2))).toBe('few_corners');
  });

  it('compares printed lengths with the drawn ones at the deed area', () => {
    expect(lengthMismatch(PAPER, 800, [20, 40, 20, 40])).toBeCloseTo(0, 9);
    // The deed says 900 sq m: every drawn side grows by sqrt(9/8), about 6%.
    expect(lengthMismatch(PAPER, 900, [20, 40, 20, 40])).toBeCloseTo(Math.sqrt(900 / 800) - 1, 9);
    expect(lengthMismatch(PAPER, 800, [20, 40, 20])).toBeNull();
    expect(lengthMismatch(PAPER, 800, null)).toBeNull();
  });

  it('compares the size from the printed scale with the size from the area', () => {
    // 10 px is 1 mm of paper; at 1:1000 1 mm is 1 m, so the drawing is 20 x 40 m = 800 sq m.
    expect(scaleMismatch(PAPER, 0.1, 1000, 800)).toBeCloseTo(0, 9);
    // At 1:500 it would be 10 x 20 m, half the size of the 800 sq m on the deed.
    expect(scaleMismatch(PAPER, 0.1, 500, 800)).toBeCloseTo(0.5, 9);
  });
});

describe('placeShape', () => {
  const shape = paperToMetres(PAPER, 800, 0, 0)!;

  it('follows the pointer with the road edge middle when no road is near', () => {
    const p = placeShape(shape, 0, [50, 60], null);
    expect(p.onRoad).toBe(false);
    near([(p.points[0][0] + p.points[1][0]) / 2, (p.points[0][1] + p.points[1][1]) / 2], [50, 60]);
    expect(signedArea(p.points)).toBeCloseTo(800, 6);
  });

  it('turns the user turn clockwise', () => {
    const p = placeShape(shape, 90, [0, 0], null);
    // The road edge, at the top (north) before, faces east after a quarter turn clockwise.
    const mid: XY = [(p.points[0][0] + p.points[1][0]) / 2, (p.points[0][1] + p.points[1][1]) / 2];
    near(mid, [0, 0]);
    expect(p.points[0][0]).toBeCloseTo(0, 6);
    expect(p.points[1][0]).toBeCloseTo(0, 6);
    expect(centroid(p.points)[0]).toBeLessThan(0);
  });

  it('lies along a road up to 25 degrees off and puts the road edge on the road line', () => {
    // A road to the north running 20 degrees off east: land lies to its south-south-east.
    const inward = rotate([0, -1], -20);
    const road = { at: [100, 200] as XY, inward };
    const p = placeShape(shape, 0, [95, 190], road);
    expect(p.onRoad).toBe(true);
    expect(p.roadTurnDeg).toBeCloseTo(-20, 6);
    const [a, b] = p.points;
    // Both road edge ends lie on the line through road.at at right angles to `inward`.
    for (const q of [a, b]) expect((q[0] - 100) * inward[0] + (q[1] - 200) * inward[1]).toBeCloseTo(0, 6);
    near([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [100, 200]);
    // The plot lies on the land side.
    const c = centroid(p.points);
    expect((c[0] - 100) * inward[0] + (c[1] - 200) * inward[1]).toBeGreaterThan(0);
    expect(signedArea(p.points)).toBeCloseTo(800, 6);
  });

  it('does not turn more than 25 degrees by itself', () => {
    const road = { at: [0, 0] as XY, inward: rotate([0, -1], -(MAX_ROAD_TURN_DEG + 5)) };
    const p = placeShape(shape, 0, [7, 8], road);
    expect(p.onRoad).toBe(false);
    near([(p.points[0][0] + p.points[1][0]) / 2, (p.points[0][1] + p.points[1][1]) / 2], [7, 8]);
    // With the user's turn added, the same road is in reach.
    const q = placeShape(shape, 20, [7, 8], road);
    expect(q.onRoad).toBe(true);
  });

  it('never fits a plot with no road edge to a road', () => {
    const noRoad = paperToMetres(PAPER, 800, 0, null)!;
    const p = placeShape(noRoad, 0, [3, 4], { at: [0, 0], inward: [0, -1] });
    expect(p.onRoad).toBe(false);
    near(centroid(p.points), [3, 4]);
  });
});

describe('cornersOnMap', () => {
  it('holds the area to the deed area as shown, on the link grid', async () => {
    const { cornersOnMap } = await import('./onMap');
    const { makeProjection, lngLatArea } = await import('../data/geo');
    const { formatOneDp } = await import('../data/units');
    const proj = makeProjection([100.5768, 13.7366]);
    for (const area of [4778.8, 451.2, 19844, 1234.5]) {
      const shape = paperToMetres(PAPER.map(([x, y]) => [x * 1.3 + y * 0.2, y] as XY), area, 17, 0)!;
      const placed = placeShape(shape, 33, [12, -40], null);
      const ring = cornersOnMap(placed.points, proj, area);
      expect(formatOneDp(lngLatArea(ring))).toBe(formatOneDp(area));
      for (const [lng, lat] of ring) {
        expect(Math.abs(lng * 1e7 - Math.round(lng * 1e7))).toBeLessThan(1e-6);
        expect(Math.abs(lat * 1e7 - Math.round(lat * 1e7))).toBeLessThan(1e-6);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import type { LngLat } from '../../types';
import { makeProjection, type XY } from '../../data/geo';
import { northAngleDeg, outwardNormal, planGeometry, roadDownRotation, scaleBarLength, sectionGeometry, sectionMetres, spreadLabels } from './drawings';

const proj = makeProjection([100.57, 13.73]);
const ll = (pts: XY[]): LngLat[] => pts.map(proj.toLngLat);
// A 30 x 40 m plot, road along the south edge (edge 0 runs west to east), counter-clockwise.
const RECT: XY[] = [[-15, -20], [15, -20], [15, 20], [-15, 20]];
const rectFloor = (x0: number, y0: number, x1: number, y1: number, base: number, top: number) => ({
  base,
  top,
  polygons: [[ll([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])]],
});

describe('scale bar', () => {
  it('picks the longest round length that fits', () => {
    expect(scaleBarLength(2, 100)).toBe(50);
    expect(scaleBarLength(2, 99)).toBe(20);
    expect(scaleBarLength(20, 50)).toBe(5);
  });
});

describe('orientation', () => {
  it('finds the outward normal for either winding', () => {
    expect(outwardNormal(RECT, 0).map((v) => Math.round(v) + 0)).toEqual([0, -1]);
    const cw = [...RECT].reverse();
    // In the clockwise ring, edge 2 is the south edge (from [15,-20] to [-15,-20]).
    expect(outwardNormal(cw, 2).map((v) => Math.round(v) + 0)).toEqual([0, -1]);
  });

  it('keeps north up when the road already faces south', () => {
    expect(Math.abs(roadDownRotation(RECT, 0))).toBeCloseTo(0, 9);
    expect(northAngleDeg(roadDownRotation(RECT, 0))).toBeCloseTo(0, 6);
  });

  it('turns the plan when the road is on the east edge, and the north arrow turns with it', () => {
    const phi = roadDownRotation(RECT, 1);
    // Edge 1 faces east; turning it to the bottom is a quarter turn clockwise, so north points right (90).
    expect(northAngleDeg(phi)).toBeCloseTo(90, 6);
  });
});

describe('plan', () => {
  it('draws the outline, one road edge and labels each edge with its engine length', () => {
    const g = planGeometry(
      {
        plot: ll(RECT),
        edges: [
          { kind: 'road', length: 30, roadName: 'Test Soi', width: 12 },
          { kind: 'neighbour', length: 40, roadName: null, width: null },
          { kind: 'neighbour', length: 30, roadName: null, width: null },
          { kind: 'neighbour', length: 40, roadName: null, width: null },
        ],
        refEdge: 0,
        setbacks: [],
        groundPlate: [],
      },
      400,
      300,
    );
    expect(g).not.toBeNull();
    expect(g!.roadEdges).toHaveLength(1);
    expect(g!.labels.filter((l) => l.kind === 'edge').map((l) => l.text)).toEqual(['30.00 m', '40.00 m', '30.00 m', '40.00 m']);
    expect(g!.labels.find((l) => l.kind === 'road')?.text).toBe('Test Soi, 12.0 m');
  });
});

describe('section', () => {
  const input = {
    plot: ll(RECT),
    refEdge: 0,
    roadWidth: 12,
    setback: 6,
    heightAtSetback: 36,
    floors: [rectFloor(-9, -14, 9, 14, 0, 3.2), rectFloor(-9, -10, 9, 14, 3.2, 6.4)],
    roofDeck: 6.4,
    withRoof: 7.6,
  };

  it('puts the far side where the engine height requires: h / 2 minus the setback', () => {
    expect(sectionMetres(input).farOffset).toBeCloseTo(12, 9);
  });

  it('measures each floor from the road edge into the plot', () => {
    const m = sectionMetres(input);
    expect(m.floors[0].near).toBeCloseTo(6, 3);
    expect(m.floors[0].far).toBeCloseTo(34, 3);
    expect(m.floors[1].near).toBeCloseTo(10, 3);
    expect(m.depth).toBeCloseTo(40, 3);
  });

  it('draws the 2 to 1 line through the allowed height at the setback line', () => {
    const g = sectionGeometry(input, 332, 260, 'Test Soi, 12.0 m');
    const slope = (g.slope.y1 - g.slope.y2) / (g.slope.x2 - g.slope.x1);
    expect(slope).toBeCloseTo(2, 6);
    const yAtSetback = g.slope.y1 - 2 * (g.setbackX - g.slope.x1);
    expect(yAtSetback).toBeCloseTo(g.limitMark.y, 6);
    expect(g.floors).toHaveLength(2);
  });

  it('never overlaps stacked labels', () => {
    expect(spreadLabels([50, 52, 40], 15, 10)).toEqual([55, 70, 40]);
  });
});

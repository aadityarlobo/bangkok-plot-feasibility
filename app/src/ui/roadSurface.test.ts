// No road surface warning across a plot edge that lies on the legal road line (DECISIONS 67).
import { describe, expect, it } from 'vitest';
import type { LngLat, RoadFeature } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { siteNotes } from './siteNotes';

const proj = makeProjection([100.575, 13.735]);
const ll = (pts: XY[]): LngLat[] => pts.map(proj.toLngLat);
const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] => ll([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]);
// A 10 m road whose centreline runs along y = -5, so its legal line on the north side is y = 0.
const road: RoadFeature = { id: 'r', name: 'Soi Test', width: 10, surface: 8, layer: 'district', register: true, lines: [ll([[-50, -5], [100, -5]])] };
const notes = (plot: LngLat[], surface: LngLat[]) => siteNotes({ plot, buildingCount: 0, roadAreas: [[surface]], roads: [road] }).map((n) => n.code);
// The plot's south edge from (0, y0) to (50, y0); the plot runs 40 m north.
const plot = (y0: number): LngLat[] => rect(0, y0, 50, y0 + 40).slice(0, 4);

describe('road surface warning and the legal road line', () => {
  it('a plot snapped to the legal line, with the base map surface 1 m past it, gets no warning', () => {
    expect(notes(plot(0), rect(-50, -11, 100, 1))).not.toContain('road-surface');
  });
  it('the same holds with the edge 0.4 m off the line', () => {
    expect(notes(plot(0.4), rect(-50, -11, 100, 1.5))).not.toContain('road-surface');
  });
  it('an edge 0.6 m off the line is not on it, so the warning stays', () => {
    expect(notes(plot(0.6), rect(-50, -11, 100, 1.5))).toContain('road-surface');
  });
  it('a road surface crossing the back of a snapped plot still warns', () => {
    expect(notes(plot(0), rect(-50, 35, 100, 45))).toContain('road-surface');
  });
});

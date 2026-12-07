import { describe, expect, it } from 'vitest';
import type { LngLat, RoadFeature } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { ringLineDistance, ringsOverlap, siteNotes, SUKHUMVIT_NAME } from './siteNotes';

const origin: LngLat = [100.575, 13.735];
const proj = makeProjection(origin);
const ll = (pts: XY[]): LngLat[] => pts.map(proj.toLngLat);
const square = (x: number, y: number, s: number): XY[] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const road = (name: string, line: XY[]): RoadFeature => ({ id: name, name, width: 30, surface: null, layer: 'main', register: true, lines: [ll(line)] });

describe('ringsOverlap', () => {
  it('finds a vertex inside, crossing edges, and nothing for apart rings', () => {
    expect(ringsOverlap(square(0, 0, 10), square(5, 5, 10))).toBe(true);
    // A cross shape: no vertex of either inside the other, but the edges cross.
    expect(ringsOverlap([[0, 4], [20, 4], [20, 6], [0, 6]], [[9, -5], [11, -5], [11, 15], [9, 15]])).toBe(true);
    expect(ringsOverlap(square(0, 0, 10), square(20, 0, 10))).toBe(false);
    expect(ringsOverlap(square(0, 0, 10), [[0, 0], [1, 1]])).toBe(false);
  });
});

describe('ringLineDistance', () => {
  it('is the gap to the nearest segment, and 0 when the line enters', () => {
    expect(ringLineDistance(square(0, 0, 10), [[-5, 30], [15, 30]])).toBeCloseTo(20, 6);
    expect(ringLineDistance(square(0, 0, 10), [[-5, 5], [15, 5]])).toBe(0);
    expect(ringLineDistance(square(0, 0, 10), [[5, 5], [5, 6]])).toBe(0);
  });
});

describe('siteNotes', () => {
  const plot = ll(square(0, 0, 40));

  it('says nothing for a clear plot far from Sukhumvit', () => {
    expect(siteNotes({ plot, buildingCount: 0, roadAreas: [[ll(square(100, 100, 10))]], roads: [road(SUKHUMVIT_NAME, [[-200, 300], [200, 300]])] })).toEqual([]);
  });

  it('counts buildings, finds a road surface overlap and Sukhumvit within 50 m', () => {
    const notes = siteNotes({
      plot,
      buildingCount: 3,
      roadAreas: [[ll(square(35, 10, 20))]],
      roads: [road(SUKHUMVIT_NAME, [[-200, 85], [200, 85]])],
    });
    expect(notes.map((n) => n.code)).toEqual(['buildings', 'road-surface', 'sukhumvit']);
    expect(notes[0].message).toBe('Assumes the 3 existing buildings are cleared.');
    expect(notes[2].message).toBe('The plot is within 50 m of Sukhumvit Road: check the official map for the Sukhumvit frontage.');
  });

  it('ignores a soi of Sukhumvit and a main road 51 m away', () => {
    const notes = siteNotes({
      plot,
      buildingCount: 1,
      roadAreas: [],
      roads: [road(`${SUKHUMVIT_NAME} 49`, [[-200, 45], [200, 45]]), road(SUKHUMVIT_NAME, [[-200, 91], [200, 91]])],
    });
    expect(notes.map((n) => n.code)).toEqual(['buildings']);
    expect(notes[0].message).toBe('Assumes the existing building is cleared.');
  });

  it('needs three corners', () => {
    expect(siteNotes({ plot: plot.slice(0, 2), buildingCount: 2, roadAreas: [], roads: [] })).toEqual([]);
  });
});

// Existing buildings and the plot (live-test finding 3): which are counted as on the plot (cleared), and
// which are kept but cross the plot outline (drawn see-through, named in a note).

import { describe, expect, it } from 'vitest';
import type { BuildingFeature, LngLat, SiteData } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { siteNotes } from '../ui/siteNotes';
import { buildingsOnPlot, crossingBuildings } from './ghosts';

const origin: LngLat = [100.575, 13.735];
const proj = makeProjection(origin);
const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] =>
  ([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ] as XY[]).map(proj.toLngLat);
const building = (id: number, ring: LngLat[]): BuildingFeature => ({ id, h: 30, rings: [ring] });

// A 50 x 40 m plot from (0, 0) to (50, 40).
const plot = rect(0, 0, 50, 40).slice(0, 4);
const site: SiteData = {
  zone: { code: 'ย.10-4', far: 8, osr: 4, polygons: [] },
  neighbours: [],
  roads: [],
  stations: [],
  buildings: [
    building(1, rect(10, 10, 20, 20)), // wholly inside: cleared
    building(2, rect(30, 25, 60, 45)), // centre (45, 35) inside, though it crosses the outline: cleared
    building(3, rect(-20, 30, 10, 60)), // centre outside, 10 x 10 = 100 sq m inside: kept, crossing
    building(4, rect(48, -10, 70, 10)), // centre outside, 2 x 10 = 20 sq m inside: kept, crossing
    building(5, rect(-10, -10, 2, 2)), // centre outside, 2 x 2 = 4 sq m inside: too small to note
    building(6, rect(100, 100, 120, 120)), // far away
  ],
};

describe('buildings and the plot outline', () => {
  it('counts a building as on the plot (cleared) when the mean of its corners lies inside the outline', () => {
    expect(buildingsOnPlot(site, plot).sort()).toEqual([1, 2]);
  });

  it('lists kept buildings overlapping by more than 5 sq m, largest first, with the overlap', () => {
    const cleared = buildingsOnPlot(site, plot);
    const crossing = crossingBuildings(site, plot, cleared);
    expect(crossing.map((c) => c.id)).toEqual([3, 4]);
    expect(crossing[0].overlap).toBeCloseTo(100, 0);
    expect(crossing[1].overlap).toBeCloseTo(20, 0);
  });

  it('never lists a cleared building', () => {
    expect(crossingBuildings(site, plot, [1, 2, 3, 4]).map((c) => c.id)).toEqual([]);
  });

  it('adds a note naming the count and the largest overlap', () => {
    const cleared = buildingsOnPlot(site, plot);
    const notes = siteNotes({ plot, buildingCount: cleared.length, crossing: crossingBuildings(site, plot, cleared), roadAreas: [], roads: [] });
    expect(notes.find((n) => n.code === 'crossing')?.message).toBe('2 neighbouring buildings cross the plot outline and are kept. Check the outline. The largest overlap is 100 sq m.');
    const one = siteNotes({ plot, buildingCount: 0, crossing: [{ overlap: 612.4 }], roadAreas: [], roads: [] });
    expect(one.find((n) => n.code === 'crossing')?.message).toBe('1 neighbouring building crosses the plot outline and is kept. Check the outline. 612 sq m of it is inside the plot.');
    expect(siteNotes({ plot, buildingCount: 0, roadAreas: [], roads: [] }).some((n) => n.code === 'crossing')).toBe(false);
  });
});

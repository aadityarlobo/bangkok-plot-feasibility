// Buildings crossing the plot outline are cleared when a large enough part is inside (DECISIONS 66).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BuildingFeature, LngLat, SiteData } from '../types';
import { makeProjection, type XY } from '../data/geo';
import { parseBuildings } from '../data/parse';
import { plotBuildings } from '../scene/ghosts';
import { EXAMPLE_POINTS } from './examplePlot';
import { siteNotes } from './siteNotes';

const proj = makeProjection([100.575, 13.735]);
const rect = (x0: number, y0: number, x1: number, y1: number): LngLat[] =>
  ([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as XY[]).map(proj.toLngLat);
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
    building(3, rect(-20, 30, 10, 60)), // centre outside, 100 of 900 sq m inside (over 10 sq m): cleared
    building(4, rect(48, -10, 70, 10)), // centre outside, 20 of 440 sq m inside: cleared
    building(5, rect(-10, -10, 2, 2)), // 4 of 144 sq m inside (2.8%, under 10 sq m): kept, too small to note
    building(7, rect(-40, 12, 2, 16)), // 8 of 168 sq m inside (4.8%): kept, noted
    building(8, rect(-3, -3, 1, 1)), // 1 of 16 sq m inside (6.25%, over 5%): cleared
  ],
};

describe('buildings that cross the plot outline (DECISIONS 66)', () => {
  it('clears a building with more than 10 sq m or more than 5% of its footprint inside', () => {
    const on = plotBuildings(site, plot);
    expect(on.cleared.sort()).toEqual([1, 3, 4, 8]);
    expect(on.crossingCleared.map((b) => b.id).sort()).toEqual([3, 4, 8]);
    expect(on.kept.map((b) => b.id)).toEqual([7]);
  });

  it('the note says how many cross the outline and asks to check it', () => {
    const on = plotBuildings(site, plot);
    const notes = siteNotes({ plot, buildingCount: on.cleared.length, crossingCleared: on.crossingCleared.length, crossing: on.kept, roadAreas: [], roads: [] });
    expect(notes.find((n) => n.code === 'buildings')?.message).toBe('Assumes the 4 existing buildings are cleared.');
    expect(notes.find((n) => n.code === 'crossing-cleared')?.message).toBe('3 buildings cross the plot outline and are counted as on the plot, so cleared. Check the outline.');
  });

  it('the example plot still has no crossing note', () => {
    const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
    const real: SiteData = { ...site, buildings: parseBuildings(baked('buildings')) };
    const on = plotBuildings(real, [...EXAMPLE_POINTS]);
    expect(on.crossingCleared).toEqual([]);
    expect(on.kept).toEqual([]);
  });
});

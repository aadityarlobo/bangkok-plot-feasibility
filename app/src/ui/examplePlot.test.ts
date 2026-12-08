import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS } from '../types';
import { lngLatArea, pointInRing } from '../data/geo';
import { parseBuildings, parseRoads, parseZone } from '../data/parse';
import { resolveEdges } from '../data/resolve';
import { buildingsOnPlot, crossingBuildings } from '../scene/ghosts';
import { EXAMPLE_POINTS, exampleCase } from './examplePlot';
import { siteNotes } from './siteNotes';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));

describe('example plot on the real site data', () => {
  const zone = parseZone(baked('zone'));
  const site = { zone, neighbours: [], roads: parseRoads(baked('roads')), buildings: [], stations: [] };

  it('lies inside zone ย.10-4 and is 1,753.6 sq m', () => {
    for (const p of EXAMPLE_POINTS) expect(pointInRing(p, zone.polygons[0][0])).toBe(true);
    expect(lngLatArea(EXAMPLE_POINTS)).toBeCloseTo(1753.6, 1);
  });

  it('crosses no kept neighbouring building, so it gives no crossing note (DECISIONS 59)', () => {
    const buildings = { ...site, buildings: parseBuildings(baked('buildings')) };
    const ring = [...EXAMPLE_POINTS];
    const cleared = buildingsOnPlot(buildings, ring);
    const crossing = crossingBuildings(buildings, ring, cleared);
    expect(crossing).toEqual([]);
    expect(siteNotes({ plot: ring, buildingCount: cleared.length, crossing, roadAreas: [], roads: site.roads }).map((n) => n.code)).not.toContain('crossing');
  });

  it('faces Sukhumvit Soi 49 on its first edge, with the register width and the planned 16 m', () => {
    const edges = resolveEdges(exampleCase(DEFAULT_INPUTS), site);
    expect(edges[0]).toMatchObject({ kind: 'road', width: 15, widthSource: 'register', plannedWidth: 16 });
    expect(edges[0].roadName).toBe('Sukhumvit Soi 49');
    expect(edges[0].road?.name).toMatch(/สุขุมวิท 49/);
    expect(edges.slice(1).every((e) => e.kind === 'neighbour')).toBe(true);
  });
});

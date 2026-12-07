import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS } from '../types';
import { lngLatArea, pointInRing } from '../data/geo';
import { parseRoads, parseZone } from '../data/parse';
import { resolveEdges } from '../data/resolve';
import { EXAMPLE_POINTS, exampleCase } from './examplePlot';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));

describe('example plot on the real site data', () => {
  const zone = parseZone(baked('zone'));
  const site = { zone, neighbours: [], roads: parseRoads(baked('roads')), buildings: [], stations: [] };

  it('lies inside zone ย.10-4 and is about 1,900 sq m', () => {
    for (const p of EXAMPLE_POINTS) expect(pointInRing(p, zone.polygons[0][0])).toBe(true);
    expect(Math.round(lngLatArea(EXAMPLE_POINTS))).toBeGreaterThan(1850);
    expect(Math.round(lngLatArea(EXAMPLE_POINTS))).toBeLessThan(1950);
  });

  it('faces Sukhumvit Soi 49 on its first edge, with the register width and the planned 16 m', () => {
    const edges = resolveEdges(exampleCase(DEFAULT_INPUTS), site);
    expect(edges[0]).toMatchObject({ kind: 'road', width: 15, widthSource: 'register', plannedWidth: 16 });
    expect(edges[0].roadName).toBe('Sukhumvit Soi 49');
    expect(edges[0].road?.name).toMatch(/สุขุมวิท 49/);
    expect(edges.slice(1).every((e) => e.kind === 'neighbour')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { evaluate, pushDesign } from '../engine';
import type { Design } from '../engine';
import { SITE, makeInput, neighbour, rect, road } from '../engine/__tests__/kit';
import { lngLatArea } from '../data/geo';
import {
  attributionFor,
  buildingSolids,
  CAP_BAND,
  compareSolids,
  envelopeSolids,
  FLOOR_EDGE,
  focusGroundSolids,
  focusVolumeSolids,
  GROUND,
  GROUND_SLAB,
  groundSolids,
  parkingLevels,
  PLATE_INSET,
  roofSolids,
} from './resultSolids';
import { areaLabels, compareEdges, designOutline, designTag, envelopeEdges, failures, plateEdges, setbackLabels, slopePlane } from './resultOverlay';

// A 40 x 50 m plot on a 12 m road: the tower track is allowed and the slope cuts the upper floors.
const result = evaluate(makeInput(rect(40, 50), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
const tracks = result.tracks;
if (!tracks) throw new Error('expected a valid result');
const tower = tracks.tower;
const designA = result.designs.find((d) => d.id === 'A') as Design;
const attr = attributionFor(result.attributionByTrack, result.attribution, tower);

describe('allowed space', () => {
  it('draws every slice at its own base and top in one neutral tone, never the slope colour', () => {
    const solids = envelopeSolids(tower);
    const pieces = tower.slices.reduce((n, s) => n + s.polygons.length, 0);
    expect(solids).toHaveLength(pieces);
    expect(solids[0]).toMatchObject({ base: tower.slices[0].base, height: tower.slices[0].top, tone: '--scene-space' });
    expect(solids.every((s) => s.tone === '--scene-space')).toBe(true);
  });

  it('has crisp edges up to the top slice', () => {
    const edges = envelopeEdges(tower);
    expect(edges.length).toBeGreaterThan(0);
    expect(Math.max(...edges.map((e) => Math.max(e.a[2], e.b[2])))).toBe(tower.slices[tower.slices.length - 1].top);
  });

  it('draws nothing for a track that is not allowed', () => {
    const narrow = evaluate(makeInput(rect(40, 50), [road(8), neighbour(), neighbour(), neighbour()]), SITE);
    expect(narrow.tracks?.tower.allowed).toBe(false);
    expect(envelopeSolids(narrow.tracks!.tower)).toEqual([]);
    expect(envelopeEdges(narrow.tracks!.tower)).toEqual([]);
  });
});

describe('design', () => {
  const floors = (solids: ReturnType<typeof buildingSolids>) => solids.filter((s) => s.tone !== '--scene-roof-plant');

  it('splits every storey into a window band and a floor edge, inside its own base and top, inset 5 cm', () => {
    const solids = floors(buildingSolids(designA, 'condo'));
    const parking = parkingLevels(designA);
    const pieces = designA.floors.reduce((n, f) => n + f.polygons.length, 0);
    expect(solids).toHaveLength(pieces * 2);
    designA.floors.forEach((f, i) => {
      const [band, edge] = [solids[2 * i], solids[2 * i + 1]];
      expect(band.base).toBe(f.base);
      expect(edge.height).toBe(f.top);
      expect(band.height).toBe(edge.base);
      expect(edge.height - edge.base).toBeCloseTo(Math.min(FLOOR_EDGE[parking.has(f.level) ? 'parking' : 'condo'], (f.top - f.base) * 0.35), 9);
      expect(lngLatArea(band.polygon[0])).toBeLessThan(lngLatArea(f.polygons[0][0]));
      expect(lngLatArea(band.polygon[0])).toBeGreaterThan(lngLatArea(f.polygons[0][0]) - 40 * PLATE_INSET * 2 * 2);
    });
    // The top of the building is exactly the engine's roof deck; the roof element ends at the "with roof" height.
    expect(Math.max(...solids.map((s) => s.height))).toBe(designA.floors[designA.floors.length - 1].top);
  });

  it('gives offices a thinner floor edge (more glass) than flats, with the same outline and heights', () => {
    const parking = parkingLevels(designA);
    const edges = (t: 'condo' | 'office') =>
      floors(buildingSolids(designA, t))
        .filter((_, i) => i % 2 === 1 && !parking.has(designA.floors[(i - 1) / 2].level))
        .map((s) => s.height - s.base);
    const flat = edges('condo');
    const office = edges('office');
    expect(office.length).toBe(flat.length);
    office.forEach((e, i) => expect(e).toBeLessThan(flat[i]));
    expect(floors(buildingSolids(designA, 'office')).map((s) => s.polygon)).toEqual(floors(buildingSolids(designA, 'condo')).map((s) => s.polygon));
  });

  it('puts the counted parking on the lowest floors, a floor counting when at least half of it is parking', () => {
    const levels = parkingLevels(designA);
    const area = designA.usable.parkingArea;
    expect(area).toBeGreaterThan(0);
    const sorted = [...levels].sort((a, b) => a - b);
    expect(sorted).toEqual(designA.floors.slice(0, sorted.length).map((f) => f.level));
    const covered = designA.floors.slice(0, sorted.length).reduce((s, f) => s + f.area, 0);
    expect(area - covered).toBeLessThan(designA.floors[sorted.length].area / 2);
    expect(covered - area).toBeLessThanOrEqual(designA.floors[sorted.length - 1].area / 2);
    const tones = buildingSolids(designA, 'condo');
    expect(tones.filter((s) => s.tone === '--scene-parking')).toHaveLength(sorted.length);
  });

  it('draws the roof allowance from the roof deck to the with-roof height, set in from the top floor', () => {
    const roof = roofSolids(designA);
    expect(roof.length).toBeGreaterThan(0);
    const top = designA.floors[designA.floors.length - 1];
    for (const r of roof) {
      expect(r.base).toBe(designA.heights.roofDeck.value);
      expect(r.height).toBe(designA.heights.withRoof.value);
      expect(lngLatArea(r.polygon[0])).toBeLessThan(lngLatArea(top.polygons[0][0]));
    }
  });

  it('lays the ground from the engine polygons: open, fire lane, planting, and trees only on the planting', () => {
    const g = groundSolids(designA);
    expect(g.filter((s) => s.tone === '--scene-open')).toHaveLength(designA.openPolygons.length);
    expect(g.filter((s) => s.tone === '--scene-planted')).toHaveLength(designA.plantedPolygons.length);
    expect(g.filter((s) => s.tone === '--scene-paving')).toHaveLength(designA.fireLanePolygons.length);
    expect(g.filter((s) => s.tone === '--scene-planted').every((s) => s.height === GROUND.planted)).toBe(true);
    expect(groundSolids(designA, false).some((s) => s.tone === '--scene-tree')).toBe(false);
  });

  it('edges every storey and outlines the stack; the compared design keeps its own heights', () => {
    expect(plateEdges(designA).length).toBeGreaterThanOrEqual(designA.floors.length * 4);
    expect(Math.max(...designOutline(designA).map((e) => Math.max(e.a[2], e.b[2])))).toBe(designA.floors[designA.floors.length - 1].top);
    const b = result.designs.find((d) => d.id === 'B') as Design;
    expect(Math.max(...compareSolids(b).map((s) => s.height))).toBe(b.heights.withRoof.value);
    expect(compareEdges(b).length).toBeGreaterThan(0);
    expect(designTag(b, 'tag-compare')?.text).toBe('B');
  });

  it('draws the floors of a failing push in the failure colour and names the broken rules once', () => {
    const p = pushDesign(result, 'A', { floorsDelta: 4, plateScale: 1 });
    if (!p) throw new Error('push failed');
    const f = failures(p, tower);
    expect(f.levels.size).toBeGreaterThan(0);
    const red = buildingSolids(p, 'condo', f.levels).filter((s) => s.tone === '--fail');
    expect(red.length).toBeGreaterThan(0);
    expect(f.label?.tone).toBe('fail');
    expect(f.label?.text).toMatch(/^Floors? .*: fails /);
    expect(failures(designA, tower).levels.size).toBe(0);
  });
});

describe('a rule family on the map', () => {
  it('raises the setback strips and labels each with its distance', () => {
    const sb = focusGroundSolids('setback', attr, designA);
    expect(sb.length).toBe(attr?.setback.length);
    expect(sb.every((s) => s.base === 0 && s.height === GROUND_SLAB && s.tone === '--map-setback')).toBe(true);
    const labels = setbackLabels(result, tower);
    expect(labels.length).toBe(tower.setbacks.filter((s) => s.distance > 0).length);
    expect(labels[0].text).toMatch(/^\d+\.\d{2} m$/);
  });

  it('marks the cap level as a plane and the volumes above the slope at their levels', () => {
    const area = focusVolumeSolids('area', attr, tower, 3.2);
    expect(area.every((s) => s.tone === '--rule-area')).toBe(true);
    if (tower.capLevel) expect(area.some((s) => s.base === tower.capLevel!.height && s.height === tower.capLevel!.height + CAP_BAND)).toBe(true);
    const h = focusVolumeSolids('height', attr, tower, 3.2);
    expect(h.length).toBeGreaterThan(0);
    expect(h.every((s) => s.tone === '--rule-height' && s.height > s.base)).toBe(true);
    expect(focusVolumeSolids(null, attr, tower, 3.2)).toEqual([]);
  });

  it('says what the floor area cap leaves of the allowed space, from engine figures', () => {
    const labels = areaLabels(tower, attr, designA, 3.2);
    const holds = tower.slices.reduce((n, x) => n + x.area, 0);
    expect(labels[0].text).toContain(`${holds.toLocaleString('en-US')} sq m`);
  });

  it('draws the slope as a plane through the engine limit at the setback line', () => {
    const plane = slopePlane(result, designA);
    expect(plane).not.toBeNull();
    const limit = plane!.edges[4];
    expect(limit.a[2]).toBeCloseTo(tower.heightAtSetbackLine[0].height, 6);
    expect(plane!.label.text).toContain(`${tower.heightAtSetbackLine[0].height.toFixed(1)} m`);
    // The plane rises: its far edge is on the ground.
    expect(plane!.triangles[0][0][2]).toBe(0);
  });
});

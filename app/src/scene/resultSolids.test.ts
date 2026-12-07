import { describe, expect, it } from 'vitest';
import { evaluate, pushDesign } from '../engine';
import type { Design } from '../engine';
import { SITE, makeInput, neighbour, rect, road } from '../engine/__tests__/kit';
import { lngLatArea } from '../data/geo';
import { attributionFor, CAP_BAND, designSolids, envelopeSolids, focusGroundSolids, focusVolumeSolids, GROUND_SLAB, PLATE_INSET } from './resultSolids';
import { envelopeEdges, failures, plateEdges, setbackLabels, slopePlane } from './resultOverlay';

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
    expect(solids[0]).toMatchObject({ base: tower.slices[0].base, height: tower.slices[0].top, tone: '--envelope' });
    expect(solids.every((s) => s.tone === '--envelope')).toBe(true);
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
  it('one plate per floor polygon, inset 5 cm so it never shares a face with the allowed space', () => {
    const solids = designSolids(designA);
    const pieces = designA.floors.reduce((n, f) => n + f.polygons.length, 0);
    expect(solids).toHaveLength(pieces);
    solids.forEach((s, i) => {
      const f = designA.floors[i];
      expect(s.base).toBe(f.base);
      expect(s.height).toBeLessThan(f.top);
      expect(s.height).toBeGreaterThan(f.top - 0.5);
      expect(lngLatArea(s.polygon[0])).toBeLessThan(lngLatArea(f.polygons[0][0]));
      expect(lngLatArea(s.polygon[0])).toBeGreaterThan(lngLatArea(f.polygons[0][0]) - 40 * PLATE_INSET * 2 * 2);
    });
  });

  it('edges every plate at its top and foot', () => {
    expect(plateEdges(designA).length).toBeGreaterThanOrEqual(designA.floors.length * 8);
  });

  it('draws the floors of a failing push in the failure colour and names the broken rules once', () => {
    const p = pushDesign(result, 'A', { floorsDelta: 4, plateScale: 1 });
    if (!p) throw new Error('push failed');
    const f = failures(p, tower);
    expect(f.levels.size).toBeGreaterThan(0);
    const red = designSolids(p, f.levels).filter((s) => s.tone === '--fail');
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

import { describe, expect, it } from 'vitest';
import { evaluate } from '../engine';
import type { Design } from '../engine';
import { SITE, makeInput, neighbour, rect, road } from '../engine/__tests__/kit';
import { CAP_BAND, capSolids, designSolids, envelopeSolids, GROUND_SLAB, groundSolids, highlightSolids, plateSolids } from './resultSolids';

// A 40 x 50 m plot on a 12 m road: the tower track is allowed and the slope cuts the upper floors.
const result = evaluate(makeInput(rect(40, 50), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
const tracks = result.tracks;
if (!tracks) throw new Error('expected a valid result');
const tower = tracks.tower;
const designA = result.designs.find((d) => d.id === 'A') as Design;

describe('allowed space solids', () => {
  it('draws every slice at its own base and top, slope-cut slices in the cut tone', () => {
    const solids = envelopeSolids(tower);
    const pieces = tower.slices.reduce((n, s) => n + s.polygons.length, 0);
    expect(solids).toHaveLength(pieces);
    expect(solids[0]).toMatchObject({ base: tower.slices[0].base, height: tower.slices[0].top, tone: '--envelope' });
    const last = tower.slices[tower.slices.length - 1];
    expect(last.area).toBeLessThan(tower.slices[0].area);
    expect(solids[solids.length - 1]).toMatchObject({ base: last.base, height: last.top, tone: '--envelope-cut' });
  });

  it('draws nothing for a track that is not allowed', () => {
    const narrow = evaluate(makeInput(rect(40, 50), [road(8), neighbour(), neighbour(), neighbour()]), SITE);
    expect(narrow.tracks?.tower.allowed).toBe(false);
    expect(envelopeSolids(narrow.tracks!.tower)).toEqual([]);
    expect(plateSolids(narrow.tracks!.tower)).toEqual([]);
    expect(capSolids(narrow.tracks!.tower)).toEqual([]);
  });

  it('draws the ground plate as a thin slab and the cap as a band at the cap height', () => {
    expect(plateSolids(tower)).toEqual([{ polygon: tower.groundPlate, base: 0, height: GROUND_SLAB, tone: '--envelope-plate' }]);
    if (tower.capLevel) {
      const band = capSolids(tower);
      expect(band.length).toBeGreaterThan(0);
      expect(band[0]).toMatchObject({ base: tower.capLevel.height, height: tower.capLevel.height + CAP_BAND, tone: '--rule-area' });
    }
  });
});

describe('design solids', () => {
  it('one plate per floor polygon, each a little under its storey, alternating tones', () => {
    const solids = designSolids(designA);
    const pieces = designA.floors.reduce((n, f) => n + f.polygons.length, 0);
    expect(solids).toHaveLength(pieces);
    solids.forEach((s, i) => {
      const f = designA.floors[i];
      expect(s.base).toBe(f.base);
      expect(s.height).toBeLessThan(f.top);
      expect(s.height).toBeGreaterThan(f.top - 0.5);
      expect(s.tone).toBe(f.level % 2 ? '--floor-a' : '--floor-b');
    });
  });

  it('lays the planted plot and the fire lane on the ground', () => {
    const g = groundSolids(designA, result.input.plot);
    expect(g[0]).toMatchObject({ base: 0, tone: '--planted' });
    expect(g[0].polygon[0]).toEqual(result.input.plot);
    expect(g.slice(1).every((s) => s.tone === '--fire-lane' && s.base === 0)).toBe(true);
    expect(g.length - 1).toBe(designA.fireLane?.length ?? 0);
  });
});

describe('rule highlight solids', () => {
  const attr = result.attribution;
  it('needs a family and an attribution', () => {
    expect(highlightSolids(null, attr, tower, 3.2)).toEqual([]);
    expect(highlightSolids('setback', null, tower, 3.2)).toEqual([]);
  });

  it('puts setback strips and open ground on the ground, slope and cap losses at their levels', () => {
    const sb = highlightSolids('setback', attr, tower, 3.2);
    expect(sb.length).toBe(attr?.setback.length);
    expect(sb.every((s) => s.base === 0 && s.tone === '--rule-setback')).toBe(true);
    const h = highlightSolids('height', attr, tower, 3.2);
    expect(h.length).toBeGreaterThan(0);
    const first = attr!.height[0];
    const slice = tower.slices.find((s) => s.level === first.level);
    expect(h[0].base).toBe(slice ? slice.base : (first.level - 1) * 3.2);
    expect(h.every((s) => s.tone === '--rule-height' && s.height > s.base)).toBe(true);
    const a = highlightSolids('area', attr, tower, 3.2);
    expect(a.every((s) => s.tone === '--rule-area')).toBe(true);
    expect(highlightSolids('open', attr, tower, 3.2).every((s) => s.base === 0 && s.tone === '--rule-open')).toBe(true);
  });
});

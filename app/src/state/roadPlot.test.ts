// A plot made from the road: the rectangle's geometry, the deed-area fit, and the store's rules for the
// Frontage, Depth and Deed fields, hand edits, undo, Cancel, building plots and the link.

import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LngLat, SiteData } from '../types';
import { DEFAULT_INPUTS } from '../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../data/parse';
import { lngLatArea, makeProjection } from '../data/geo';
import { formatOneDp } from '../data/units';
import { resolveCase, resolveEdges } from '../data/resolve';
import { evaluate } from '../engine';
import { deedComparison } from '../ui/deedText';
import { useCaseStore, untouchedRoadShape } from './store';
import { inZone } from './drawCheck';
import { decodeHash, encodeCase, inputsFromLink } from './urlHash';
import { depthTo, fitArea, frameFrom, lengthBetween, rectCorners, rectPoints, sideRefusal, type RectFrame } from './roadRect';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

// Sukhumvit Soi 49's west legal road line, near the example plot: start, a point 30 m north, the block to the west.
const A: LngLat = [100.576956, 13.736441];
const proj = makeProjection(A);
const N: LngLat = proj.toLngLat([-0.0, 30]);
const WEST: LngLat = proj.toLngLat([-1, 0]);
const frameOf = (): RectFrame => frameFrom(A, N, WEST) as RectFrame;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const s = () => useCaseStore.getState();
const ring = () => s().inputs.plot.map((c) => c.at);

beforeEach(() => {
  useCaseStore.setState({ site, inputs: { ...DEFAULT_INPUTS }, draft: [], drawing: false, drawWay: 'corners', shape: null, deedArea: null, past: [], future: [], dragging: false });
});

describe('the rectangle', () => {
  it('has the road edge first, at right angles, on the side away from the road', () => {
    const pts = rectPoints(frameOf(), 20, 40);
    const p = makeProjection(A);
    const xy = pts.map(p.toXY);
    expect(xy[0]).toEqual([0, 0]);
    expect(xy[1][0]).toBeCloseTo(0, 6);
    expect(xy[1][1]).toBeCloseTo(20, 6);
    // West of the frontage: x negative.
    expect(xy[2][0]).toBeCloseTo(-40, 6);
    expect(xy[3][0]).toBeCloseTo(-40, 6);
    expect(lngLatArea(pts)).toBeCloseTo(800, 3);
  });

  it('on the link grid, frontage, depth and area stay within the grid (about 1 cm)', () => {
    const c = rectCorners(frameOf(), 20, 40);
    expect(lengthBetween(c[0], c[1])).toBeCloseTo(20, 1);
    expect(lengthBetween(c[1], c[2])).toBeCloseTo(40, 1);
    expect(Math.abs(lngLatArea(c) - 800)).toBeLessThan(0.7);
  });

  it('only grows away from the road: a pointer on the road side gives depth 0', () => {
    const f = frameOf();
    expect(depthTo(f, proj.toLngLat([-12.3, 5]))).toBeCloseTo(12.3, 6);
    expect(depthTo(f, proj.toLngLat([9, 5]))).toBe(0);
  });

  it('refuses a frontage or depth under 4 m, with the length in plain words', () => {
    expect(sideRefusal('frontage', 3.9)).toBe('The frontage must be at least 4 m. This one is 3.9 m.');
    expect(sideRefusal('depth', 0)).toBe('The depth must be at least 4 m. This one is 0.0 m.');
    expect(sideRefusal('frontage', 4)).toBeNull();
  });

  it('has no frame for a frontage of no length', () => {
    expect(frameFrom(A, A, WEST)).toBeNull();
  });
});

describe('fitting the deed area', () => {
  it('1 rai 0 ngan 74.4 square wah on a 20 m frontage lands on 1,897.6 sq m as displayed', () => {
    const fit = fitArea(frameOf(), 20, 1600 + 74.4 * 4);
    expect(fit).not.toBeNull();
    expect(formatOneDp(lngLatArea((fit as { corners: LngLat[] }).corners))).toBe('1,897.6');
    expect((fit as { depth: number }).depth).toBeCloseTo(94.88, 1);
  });

  it('matches the area as displayed for any frontage, direction and area (500 random cases)', () => {
    const r = rng(7);
    for (let i = 0; i < 500; i++) {
      const ang = r() * Math.PI * 2;
      const start: LngLat = [100.56 + r() * 0.02, 13.73 + r() * 0.01];
      const p = makeProjection(start);
      const f = frameFrom(start, p.toLngLat([Math.cos(ang) * 10, Math.sin(ang) * 10]), p.toLngLat([-Math.sin(ang), Math.cos(ang)])) as RectFrame;
      const frontage = 4 + r() * 120;
      const area = Math.round((frontage * (4 + r() * 150)) * 10) / 10;
      const fit = fitArea(f, frontage, area);
      expect(fit).not.toBeNull();
      expect(formatOneDp(lngLatArea((fit as { corners: LngLat[] }).corners))).toBe(formatOneDp(area));
    }
  });

  it('gives nothing when the depth would be under 4 m', () => {
    expect(fitArea(frameOf(), 20, 60)).toBeNull();
  });

  it('says how the drawn area compares, from the numbers as displayed', () => {
    expect(deedComparison(1897.6, 1900).text).toBe('Drawn 1,897.6 sq m. Deed 1,900.0 sq m: 2.4 sq m less.');
    expect(deedComparison(1902.04, 1900).text).toBe('Drawn 1,902.0 sq m. Deed 1,900.0 sq m: 2.0 sq m more.');
    expect(deedComparison(1897.64, 1897.6).matches).toBe(true);
  });
});

describe('a road plot in the store', () => {
  const make = (frontage = 20, depth = 40) => {
    s().startDrawing('road');
    s().makeRoadPlot(frameOf(), frontage, depth, 'main:642');
  };

  it('is an ordinary four-corner plot whose first edge resolves to the road', () => {
    make();
    expect(s().drawing).toBe(false);
    expect(s().inputs.plot).toHaveLength(4);
    const d = resolveEdges(s().inputs, site);
    expect(d[0].kind).toBe('road');
    expect(d[0].roadKey).toBe('main:642');
    expect(untouchedRoadShape(s())?.frontage).toBe(20);
  });

  it('frontage and depth reshape it about the road edge, keeping corner ids and the start corner', () => {
    make();
    const ids = s().inputs.plot.map((c) => c.id);
    const start = ring()[0];
    s().setFrontage(25);
    s().setDepth(32);
    expect(s().inputs.plot.map((c) => c.id)).toEqual(ids);
    expect(ring()[0]).toEqual(start);
    expect(lengthBetween(ring()[0], ring()[1])).toBeCloseTo(25, 1);
    expect(lengthBetween(ring()[1], ring()[2])).toBeCloseTo(32, 1);
    expect(untouchedRoadShape(s())).not.toBeNull();
  });

  it('typed frontage 20 and depth 40 give 800 sq m to the displayed decimal place or within the link grid', () => {
    make(31.4, 17.2);
    s().setFrontage(20);
    s().setDepth(40);
    expect(Math.abs((lngLatArea(ring()) as number) - 800)).toBeLessThan(0.7);
  });

  it('the deed area sets the depth so the area matches exactly as displayed', () => {
    make();
    // 1 rai, 0 ngan, 74.4 square wah.
    s().setDeedArea(1600 + 74.4 * 4);
    expect(formatOneDp(lngLatArea(ring()))).toBe('1,897.6');
    expect(untouchedRoadShape(s())?.depth).toBeCloseTo(94.88, 1);
    expect(untouchedRoadShape(s())).not.toBeNull();
  });

  it('a too-small deed area is kept for comparison and does not reshape', () => {
    make();
    const before = ring();
    s().setDeedArea(50);
    expect(s().deedArea).toBe(50);
    expect(ring()).toEqual(before);
  });

  it('after a hand edit, the fields stop reshaping and the deed stays as a comparison', () => {
    make();
    s().setDeedArea(800);
    const id = s().inputs.plot[2].id;
    const at = ring()[2];
    s().beginDrag(id);
    s().dragCorner(id, [at[0] - 0.00001, at[1]]);
    s().endDrag(id);
    expect(untouchedRoadShape(s())).toBeNull();
    const edited = ring();
    s().setFrontage(30);
    s().setDepth(10);
    s().setDeedArea(900);
    expect(ring()).toEqual(edited);
    expect(s().deedArea).toBe(900);
    expect(deedComparison(lngLatArea(ring()), 900).matches).toBe(false);
  });

  it('adding a corner on an edge also counts as a hand edit', () => {
    make();
    s().insertCorner(s().inputs.plot[0].id, proj.toLngLat([0, 10]));
    expect(untouchedRoadShape(s())).toBeNull();
  });

  it('undo: a hand edit undone brings the rectangle and its fields back; a typed frontage undone restores the last one', () => {
    make();
    s().setFrontage(26);
    // Typing is grouped into one step per field; make the next one separate.
    useCaseStore.setState({});
    const id = s().inputs.plot[1].id;
    s().beginDrag(id);
    s().dragCorner(id, proj.toLngLat([3, 28]));
    s().endDrag(id);
    expect(untouchedRoadShape(s())).toBeNull();
    s().undo();
    expect(untouchedRoadShape(s())?.frontage).toBe(26);
    s().undo();
    expect(untouchedRoadShape(s())?.frontage).toBe(20);
    s().undo();
    expect(s().inputs.plot).toHaveLength(0);
    s().redo();
    expect(untouchedRoadShape(s())?.frontage).toBe(20);
  });

  it('the shared link is unchanged: it carries the corners only and reopens to the same numbers', () => {
    make();
    s().setDeedArea(1897.6);
    const hash = encodeCase(s().inputs, resolveEdges(s().inputs, site), '2026-12-07');
    const decoded = decodeHash(`#${hash}`);
    expect(decoded?.ok).toBe(true);
    const back = inputsFromLink((decoded as { ok: true; link: Parameters<typeof inputsFromLink>[0] }).link, site);
    expect(back.plot.map((c) => c.at)).toEqual(ring());
    expect(JSON.stringify(evaluate(resolveCase(back, site), site))).toBe(JSON.stringify(evaluate(resolveCase(s().inputs, site), site)));
    expect(hash).not.toMatch(/deed|shape|1897/);
  });

  it('a rectangle that leaves the zone is still made; the engine gives its usual refusal', () => {
    // A frontage running east with the plot reaching 1 km north: out of zone ย.10-4.
    s().startDrawing('road');
    s().makeRoadPlot(frameFrom(A, proj.toLngLat([30, 0]), proj.toLngLat([0, 1])) as RectFrame, 30, 1000, 'main:642');
    expect(s().inputs.plot).toHaveLength(4);
    expect(ring().some((q) => !inZone(q, site.zone))).toBe(true);
    const r = evaluate(resolveCase(s().inputs, site), site);
    expect(r.status).not.toBe('ok');
  });
});

describe('Cancel and the other ways', () => {
  it('Cancel (or Escape) at any step leaves drawing and puts back the plot from before', () => {
    s().startDrawing('road');
    s().makeRoadPlot(frameOf(), 20, 40, 'main:642');
    const before = s().inputs.plot;
    const pastLen = s().past.length;
    s().startDrawing('road');
    expect(s().inputs.plot).toHaveLength(0);
    s().cancelDrawing();
    expect(s().drawing).toBe(false);
    expect(s().inputs.plot).toEqual(before);
    expect(untouchedRoadShape(s())).not.toBeNull();
    expect(s().past.length).toBe(pastLen);
  });

  it('Cancel after placing corners corner by corner also puts the old plot back', () => {
    s().startDrawing('road');
    s().makeRoadPlot(frameOf(), 20, 40, 'main:642');
    const before = s().inputs.plot;
    s().startDrawing('corners');
    s().addCorner(proj.toLngLat([-5, 5]));
    s().addCorner(proj.toLngLat([-15, 5]));
    s().cancelDrawing();
    expect(s().inputs.plot).toEqual(before);
  });

  it('a building plot is an ordinary plot, remembered as from a building until edited', () => {
    s().startDrawing('building');
    s().makeBuildingPlot([proj.toLngLat([-5, 5]), proj.toLngLat([-25, 5]), proj.toLngLat([-25, 25]), proj.toLngLat([-5, 25])]);
    expect(s().drawing).toBe(false);
    expect(s().shape?.kind).toBe('building');
    expect(s().inputs.plot).toHaveLength(4);
    expect(untouchedRoadShape(s())).toBeNull();
  });

  it('dragging an edge middle dot adds a corner and drags it in one undo step', () => {
    s().startDrawing('road');
    s().makeRoadPlot(frameOf(), 20, 40, 'main:642');
    const n = s().past.length;
    const id = s().beginInsertDrag(s().inputs.plot[1].id, proj.toLngLat([-20, 20]));
    s().dragCorner(id, proj.toLngLat([-22, 21]));
    s().endDrag(id);
    expect(s().inputs.plot).toHaveLength(5);
    expect(s().past.length).toBe(n + 1);
    s().undo();
    expect(s().inputs.plot).toHaveLength(4);
  });

  it('Clear and Load example forget the shape and the deed', () => {
    s().startDrawing('road');
    s().makeRoadPlot(frameOf(), 20, 40, 'main:642');
    s().setDeedArea(800);
    s().clearPlot();
    expect(s().shape).toBeNull();
    expect(s().deedArea).toBeNull();
  });
});

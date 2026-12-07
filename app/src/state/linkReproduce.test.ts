// Confirm-review item 1: a shared link reopens with identical numbers. Corners are snapped to the link's
// grid when they enter the store, so encoding a case, decoding it and loading it again gives the same
// EngineInput and the same EngineResult, to the last bit.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS, type BuildingType, type CaseInputs, type LngLat, type SiteData } from '../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../data/parse';
import { resolveCase, resolveEdges } from '../data/resolve';
import { makeProjection } from '../data/geo';
import { evaluate } from '../engine';
import { EXAMPLE_POINTS } from '../ui/examplePlot';
import { useCaseStore } from './store';
import { decodeHash, encodeCase, inputsFromLink } from './urlHash';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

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

const centre: LngLat = [EXAMPLE_POINTS.reduce((s, p) => s + p[0], 0) / EXAMPLE_POINTS.length, EXAMPLE_POINTS.reduce((s, p) => s + p[1], 0) / EXAMPLE_POINTS.length];
const proj = makeProjection(centre);

/** The case as reopened from its own link, through the store as the app loads it. */
function reopen(inputs: CaseInputs): CaseInputs {
  const hash = encodeCase(inputs, resolveEdges(inputs, site), '2026-12-07');
  const decoded = decodeHash(`#${hash}`);
  if (!decoded?.ok) throw new Error('decode failed');
  useCaseStore.getState().loadCase(inputsFromLink(decoded.link, site));
  return useCaseStore.getState().inputs;
}

/**
 * A road typed by hand is keyed by the random id of the corner it is named after, and a link stores the corner's
 * position in the outline instead, so a reopened case has new ids. Keys are compared by that position; every
 * other value must be identical.
 */
function byPosition<T>(value: T, inputs: CaseInputs): unknown {
  const index = new Map(inputs.plot.map((c, i) => [c.id, i]));
  return JSON.parse(JSON.stringify(value).replace(/user:([\w-]+)/g, (m, id: string) => (index.has(id) ? `user:#${index.get(id)}` : m)));
}

function expectSameAnswer(before: CaseInputs, after: CaseInputs): void {
  const a = resolveCase(before, site);
  const b = resolveCase(after, site);
  expect(b.plot).toEqual(a.plot);
  expect(byPosition(b, after)).toEqual(byPosition(a, before));
  expect(byPosition(evaluate(b, site), after)).toEqual(byPosition(evaluate(a, site), before));
}

describe('a shared link reopens the same case', () => {
  useCaseStore.getState().setSite(site);

  it('200 random plots: encode, decode, load give an identical EngineInput and EngineResult', () => {
    const r = rng(11);
    let ok = 0;
    for (let k = 0; k < 200; k++) {
      const n = 3 + Math.floor(r() * 5);
      const R = 15 + r() * 25;
      const off: [number, number] = [(r() - 0.5) * 60, (r() - 0.5) * 60];
      // Corners at full double precision, as a mouse gives them.
      const pts = Array.from({ length: n }, (_, i): LngLat => {
        const a = (2 * Math.PI * (i + 0.3 * r())) / n;
        const rad = R * (0.6 + 0.4 * r());
        return proj.toLngLat([off[0] + Math.cos(a) * rad, off[1] + Math.sin(a) * rad]);
      });
      const types: BuildingType[] = ['condo', 'office'];
      // The first edge is a road typed by hand, with a width, as a user sets one; the rest auto-detect.
      const key = 'user:c0';
      useCaseStore.getState().loadCase({
        ...DEFAULT_INPUTS,
        buildingType: types[k % 2],
        floorHeight: [2.8, 3.2, 4.1][k % 3],
        plot: pts.map((at, i) => ({ id: `c${i}`, at })),
        edges: { c0: { kind: 'road', touched: true, roadKey: key } },
        roadWidths: { [key]: [6, 10, 12.5, 18, 30][k % 5] },
        plannedWidths: {},
      });
      const before = useCaseStore.getState().inputs;
      const after = reopen(before);
      expectSameAnswer(before, after);
      if (evaluate(resolveCase(before, site), site).status === 'ok') ok++;
    }
    expect(ok).toBeGreaterThan(100);
  }, 600000);

  it('through the store: placing, dragging (during and on release) and inserting keep corners on the link grid', () => {
    const r = rng(5);
    const jitter = (p: LngLat): LngLat => [p[0] + (r() - 0.5) * 3e-8, p[1] + (r() - 0.5) * 3e-8];
    const s = (): ReturnType<typeof useCaseStore.getState> => useCaseStore.getState();
    s().startDrawing();
    for (const p of EXAMPLE_POINTS) s().addCorner(jitter(p));
    s().finishDrawing();
    expect(s().inputs.plot.length).toBe(EXAMPLE_POINTS.length);
    expectSameAnswer(s().inputs, reopen(s().inputs));

    // Drag: mid-drag values, then release.
    const id = s().inputs.plot[1].id;
    const at = s().inputs.plot[1].at;
    s().beginDrag(id);
    s().dragCorner(id, [at[0] + 1.23456789e-6, at[1] - 7.654321e-7]);
    expectSameAnswer(s().inputs, reopen(s().inputs));
    const id2 = s().inputs.plot[1].id;
    s().beginDrag(id2);
    s().dragCorner(id2, [at[0] + 2.3456789e-6, at[1] - 3.21987e-7]);
    const mid = s().inputs;
    s().endDrag(id2);
    expect(s().inputs.plot).toEqual(mid.plot);
    expectSameAnswer(s().inputs, reopen(s().inputs));

    // Insert a corner part way along the first edge.
    const [a, b] = s().inputs.plot;
    s().insertCorner(a.id, [a.at[0] + (b.at[0] - a.at[0]) * 0.37 + 1.1e-9, a.at[1] + (b.at[1] - a.at[1]) * 0.37 - 2.2e-9]);
    expect(s().inputs.plot.length).toBe(EXAMPLE_POINTS.length + 1);
    expectSameAnswer(s().inputs, reopen(s().inputs));
  });
});

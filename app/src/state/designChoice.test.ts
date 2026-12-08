// Fault 1: the design the tool chose comes back once it is offered again; a design picked by hand stays
// while it is offered. Run on the example plot with the real engine, as the engine bridge feeds the store.

import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS, type SiteData } from '../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../data/parse';
import { resolveCase, resolveEdges } from '../data/resolve';
import { evaluate } from '../engine';
import { exampleCase } from '../ui/examplePlot';
import { useCaseStore } from './store';
import { useResultsStore } from './results';
import { decodeHash, encodeCase, inputsFromLink } from './urlHash';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

const cs = () => useCaseStore.getState();
const rs = () => useResultsStore.getState();

/** As the engine bridge does: a new plot starts fresh, then the current result arrives. */
function evaluateNow(): void {
  const r = evaluate(resolveCase(cs().inputs, site), site);
  if (r.status !== 'ok') throw new Error('no result');
  rs().applyResult(r, cs().inputs, true);
}
function loadNew(load: () => void): void {
  load();
  rs().startFresh();
  evaluateNow();
}

/** The road the example plot faces. */
function roadKey(): string {
  const road = resolveEdges(cs().inputs, site).find((e) => e.kind === 'road' && e.roadKey);
  if (!road?.roadKey) throw new Error('the example faces no road');
  return road.roadKey;
}
function setWidth(width: number | null): void {
  cs().setRoadWidth(roadKey(), width);
  evaluateNow();
}
const offered = (id: string) => rs().result?.designs.find((d) => d.id === id)?.available ?? false;

beforeEach(() => {
  useCaseStore.setState({ site, inputs: { ...DEFAULT_INPUTS }, draft: [], drawing: false, shape: null, deedArea: null, past: [], future: [], dragging: false });
  rs().clear();
  loadNew(() => cs().loadCase(exampleCase(cs().inputs)));
});

describe('the design on screen', () => {
  it('moves back to the best design when the tool had moved it itself', () => {
    expect(rs().selected).toBe('A');
    setWidth(8);
    expect(offered('A')).toBe(false);
    expect(rs().selected).toBe('C');
    setWidth(null);
    expect(offered('A')).toBe(true);
    expect(rs().selected).toBe('A');
  });

  it('keeps a design picked by hand while it is offered, and brings it back when it is offered again', () => {
    rs().selectDesign('B');
    expect(rs().selected).toBe('B');
    setWidth(30);
    expect(rs().selected).toBe('B');
    setWidth(8);
    expect(offered('B')).toBe(false);
    expect(rs().selected).toBe('C');
    setWidth(null);
    expect(rs().selected).toBe('B');
  });

  it('keeps a hand pick of a low design when the tower comes back', () => {
    setWidth(8);
    rs().selectDesign('C');
    setWidth(null);
    expect(rs().selected).toBe('C');
  });

  it('from a share link with the tower refused, moves to the tower once the road allows it', () => {
    setWidth(8);
    const hash = encodeCase(cs().inputs, resolveEdges(cs().inputs, site), '2026-12-07');
    const decoded = decodeHash(`#${hash}`);
    if (!decoded?.ok) throw new Error('decode failed');
    rs().clear();
    loadNew(() => cs().loadCase(inputsFromLink(decoded.link, site)));
    expect(rs().selected).toBe('C');
    setWidth(null);
    expect(rs().selected).toBe('A');
  });

  it('a share link forgets the pick made on the plot before it, and the tool chooses again', () => {
    rs().selectDesign('B');
    const hash = encodeCase(cs().inputs, resolveEdges(cs().inputs, site), '2026-12-07');
    const decoded = decodeHash(`#${hash}`);
    if (!decoded?.ok) throw new Error('decode failed');
    loadNew(() => cs().loadCase(inputsFromLink(decoded.link, site)));
    expect(rs().selected).toBe('A');
    setWidth(8);
    setWidth(null);
    expect(rs().selected).toBe('A');
  });
});

// The auto rule's second pass (live-test finding 1): when no edge meets a road on the first pass, the
// edge nearest a road (within 30 degrees, at most 10 m from the road's edge) is taken as the road edge.

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_INPUTS, type CaseInputs, type Corner, type LngLat, type RoadFeature, type SiteData } from '../types';
import { evaluate } from '../engine';
import { decodeHash, encodeCase, inputsFromLink } from '../state/urlHash';
import { useCaseStore } from '../state/store';
import { snapToLinkGrid } from '../state/plotEdits';
import { makeProjection, type XY } from './geo';
import { parseNeighbours, parseRoads, parseStations, parseZone } from './parse';
import { resolveCase, resolveEdges } from './resolve';
import { NEAREST_MAX_GAP_M } from './roadMatch';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const ll = (x: number, y: number): LngLat => proj.toLngLat([x, y] as XY);

function road(id: string, width: number, pts: [number, number][]): RoadFeature {
  return { id, name: `name ${id}`, width, surface: null, layer: 'district', register: true, lines: [pts.map(([x, y]) => ll(x, y))] };
}

const siteWith = (...roads: RoadFeature[]): SiteData => ({ zone: { code: 'ย.10-4', far: 8, osr: 4, polygons: [] }, neighbours: [], roads, buildings: [], stations: [] });

// A 6 m soi along y = 0: the first pass reaches 4 + 3 = 7 m from the centreline, so a gap of 4 m.
const soi = road('district:1', 6, [[-300, 0], [300, 0]]);
const site = siteWith(soi);

const plot = (pts: [number, number][]): CaseInputs => ({
  ...DEFAULT_INPUTS,
  plot: pts.map(([x, y], i): Corner => ({ id: `c${i}`, at: snapToLinkGrid(ll(x, y)) })),
});
const box = (y0: number, y1 = 60, x0 = -30, x1 = 30): CaseInputs =>
  plot([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);

describe('the nearest road, when no edge meets a road', () => {
  it('takes the edge 7 m from the soi as its road edge, marked as the nearest road', () => {
    const e = resolveEdges(box(10), site);
    expect(e.map((d) => d.kind)).toEqual(['road', 'neighbour', 'neighbour', 'neighbour']);
    expect(e[0]).toMatchObject({ roadKey: 'district:1', width: 6, widthSource: 'register', auto: true });
    expect(e[0].nearestGap).toBeCloseTo(7, 1);
    expect(e.slice(1).every((d) => d.nearestGap == null)).toBe(true);
  });

  it('leaves a plot inside a block, more than 10 m from any road, without a road', () => {
    const e = resolveEdges(box(3 + NEAREST_MAX_GAP_M + 0.5), site);
    expect(e.every((d) => d.kind === 'neighbour' && d.nearestGap == null)).toBe(true);
    expect(resolveEdges(box(3 + NEAREST_MAX_GAP_M - 0.5), site)[0].kind).toBe('road');
  });

  it('between two parallel roads, picks the nearer and adds no other road', () => {
    const far = road('district:2', 6, [[-300, 80], [300, 80]]);
    // South edge 7 m from the soi, north edge 9 m from the other road: within 2 m, but another road.
    const e = resolveEdges(box(10, 68), siteWith(soi, far));
    expect(e.map((d) => d.roadKey)).toEqual(['district:1', null, null, null]);
    // Turned round: the north road is now the nearer.
    const f = resolveEdges(box(12, 70), siteWith(soi, far));
    expect(f.map((d) => d.roadKey)).toEqual([null, null, 'district:2', null]);
  });

  it('adds nothing to a corner plot whose first pass already met one road', () => {
    const side = road('district:3', 6, [[0, -300], [0, 300]]);
    // South edge 6 m from the soi (first pass); west edge 9 m from the side road (would be a second-pass pick).
    const e = resolveEdges(box(6, 60, 9, 60), siteWith(soi, side));
    expect(e.map((d) => d.kind)).toEqual(['road', 'neighbour', 'neighbour', 'neighbour']);
    expect(e[0].nearestGap).toBeNull();
  });

  it('does not take an edge at 35 degrees to the road, but does at 25', () => {
    const tilted = (deg: number): CaseInputs => {
      const r = (deg * Math.PI) / 180;
      const h = 14;
      // Midpoint 8 m from the centreline (gap 5 m, beyond the first pass), turned `deg` from the soi.
      return plot([
        [-h * Math.cos(r), 8 - h * Math.sin(r)],
        [h * Math.cos(r), 8 + h * Math.sin(r)],
        [h * Math.cos(r), 70],
        [-h * Math.cos(r), 70],
      ]);
    };
    expect(resolveEdges(tilted(35), site).every((d) => d.kind === 'neighbour')).toBe(true);
    expect(resolveEdges(tilted(25), site)[0]).toMatchObject({ kind: 'road', roadKey: 'district:1' });
  });

  it('drops the mark once a corner moves so the first pass meets the road', () => {
    expect(resolveEdges(box(10), site)[0].nearestGap).not.toBeNull();
    const moved = resolveEdges(box(6), site);
    expect(moved[0]).toMatchObject({ kind: 'road', auto: true, nearestGap: null });
  });

  it('keeps a frontage traced as several edges whole, within 2 m of the nearest', () => {
    const e = resolveEdges(
      plot([
        [-30, 9],
        [0, 10.5],
        [30, 10.5],
        [30, 60],
        [-30, 60],
      ]),
      site,
    );
    expect(e.map((d) => d.roadKey)).toEqual(['district:1', 'district:1', null, null, null]);
    expect(e[0].edgesOnRoad).toBe(2);
    // An edge 2.5 m further out than the nearest does not join.
    const f = resolveEdges(
      plot([
        [-30, 9],
        [0, 9],
        [30, 14],
        [30, 60],
        [-30, 60],
      ]),
      site,
    );
    expect(f.map((d) => d.kind)).toEqual(['road', 'neighbour', 'neighbour', 'neighbour', 'neighbour']);
  });

  it('lets a kind set by hand win', () => {
    const inputs = box(10);
    const e = resolveEdges({ ...inputs, edges: { c0: { kind: 'neighbour', touched: true } } }, site);
    expect(e[0].kind).toBe('neighbour');
    const r = resolveEdges({ ...inputs, edges: { c0: { kind: 'road', touched: true, roadKey: 'district:1' } } }, site);
    expect(r[0]).toMatchObject({ kind: 'road', auto: false, nearestGap: null });
  });
});

describe('links and the nearest road', () => {
  const reopen = (inputs: CaseInputs, s: SiteData, edit?: (hash: string) => string): CaseInputs => {
    const hash = encodeCase(inputs, resolveEdges(inputs, s), '2026-12-07');
    const decoded = decodeHash(`#${edit ? edit(hash) : hash}`);
    if (!decoded?.ok) throw new Error('decode failed');
    return inputsFromLink(decoded.link, s);
  };

  it('a link saved from a second-pass case reopens with the same road and the same numbers', () => {
    const before = box(10);
    const after = reopen(before, site);
    expect(resolveCase(after, site)).toEqual(resolveCase(before, site));
    expect(resolveEdges(after, site)[0].nearestGap).toBeCloseTo(7, 1);
  });

  it('a link made before the second pass, with every edge a neighbour, still reopens that way', () => {
    const all = box(10);
    const old = reopen({ ...all, edges: Object.fromEntries(all.plot.map((c) => [c.id, { kind: 'neighbour' as const, touched: true }])) }, site, (h) => h.replace(/e=([^&]*)/, (_m, e: string) => `e=${e.replace(/!/g, '')}`));
    expect(old.plot).toHaveLength(4);
    expect(resolveEdges(old, site).every((d) => d.kind === 'neighbour')).toBe(true);
  });
});

describe('the hand-drawn plot beside Sukhumvit Soi 49/11 from the live test', () => {
  const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
  const real: SiteData = { zone: parseZone(baked('zone')), neighbours: parseNeighbours(baked('neighbours')), roads: parseRoads(baked('roads')), buildings: [], stations: parseStations(baked('stations')) };
  const LINK = '#v=1&d=2026-12-07&g=bkk2556&p=1005725872,137361204;5833,1601;1861,-6987;-5563,-1997&e=n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';
  const decoded = decodeHash(LINK);
  if (!decoded?.ok) throw new Error('decode failed');
  const points = decoded.link.points;
  const fresh = (pts: readonly LngLat[]): CaseInputs => ({ ...DEFAULT_INPUTS, plot: pts.map((at, i) => ({ id: `p${i}`, at: snapToLinkGrid(at) })) });

  /** The plot moved straight toward Soi 49/11 until its top edge's midpoint is `gap` m from the road's edge. */
  function movedTo(gap: number): LngLat[] {
    const soi49 = real.roads.find((r) => r.id === 'district:7251');
    if (!soi49) throw new Error('road missing');
    const p = makeProjection(points[0]);
    const a = p.toXY(points[0]);
    const b = p.toXY(points[1]);
    const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best: { d: number; at: XY } = { d: Infinity, at: mid };
    for (const line of soi49.lines) {
      const xy = line.map(p.toXY);
      for (let k = 0; k + 1 < xy.length; k++) {
        const [s0, s1] = [xy[k], xy[k + 1]];
        const dx = s1[0] - s0[0];
        const dy = s1[1] - s0[1];
        const t = Math.max(0, Math.min(1, ((mid[0] - s0[0]) * dx + (mid[1] - s0[1]) * dy) / (dx * dx + dy * dy)));
        const at: XY = [s0[0] + t * dx, s0[1] + t * dy];
        const d = Math.hypot(at[0] - mid[0], at[1] - mid[1]);
        if (d < best.d) best = { d, at };
      }
    }
    const k = (best.d - (gap + 3)) / best.d;
    const shift: XY = [(best.at[0] - mid[0]) * k, (best.at[1] - mid[1]) * k];
    return points.map((q) => {
      const v = p.toXY(q);
      return p.toLngLat([v[0] + shift[0], v[1] + shift[1]]);
    });
  }

  it('as drawn, its top edge is 21 m from the soi, beyond the 10 m of the second pass, so it stays without a road', () => {
    const e = resolveEdges(fresh(points), real);
    expect(e.every((d) => d.kind === 'neighbour')).toBe(true);
  });

  it('drawn 6 m from the soi, its top edge takes the soi as the nearest road and the plot gets a result', () => {
    const inputs = fresh(movedTo(6));
    const e = resolveEdges(inputs, real);
    const roads = e.filter((d) => d.kind === 'road');
    expect(roads).toHaveLength(1);
    expect(e[0].road?.name).toContain('49/11');
    expect(e[0].width).toBe(6);
    expect(e[0].nearestGap).toBeCloseTo(6, 0);
    const result = evaluate(resolveCase(inputs, real), real);
    expect(result.status).toBe('ok');
  });

  it('opened from the link made before the fix, it still has no road edge', () => {
    const inputs = inputsFromLink(decoded.link, real);
    expect(resolveEdges(inputs, real).every((d) => d.kind === 'neighbour')).toBe(true);
  });
});

describe('the road width stepper', () => {
  beforeEach(() => {
    useCaseStore.getState().setSite(site);
    useCaseStore.getState().loadCase(box(6));
  });

  it('shows the register width again when stepped back to it', () => {
    const s = useCaseStore.getState;
    s().setRoadWidth('district:1', 6.1);
    expect(resolveEdges(s().inputs, site)[0].widthSource).toBe('user');
    s().setRoadWidth('district:1', 6);
    expect(s().inputs.roadWidths).toEqual({});
    expect(resolveEdges(s().inputs, site)[0].widthSource).toBe('register');
  });
});

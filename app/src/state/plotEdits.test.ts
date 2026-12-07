import { describe, expect, it } from 'vitest';
import type { Corner, EdgeInput, LngLat } from '../types';
import type { EdgeDetail } from '../data/resolve';
import { insertCorner, mergeCloseCorners, mergeEdges, nearNeighbour, removeCorner } from './plotEdits';

const c = (id: string, at: LngLat): Corner => ({ id, at });
const square = [c('a', [100.57, 13.73]), c('b', [100.5704, 13.73]), c('c', [100.5704, 13.7304]), c('d', [100.57, 13.7304])];

function detail(kind: EdgeDetail['kind'], width: number | null = null, roadKey: string | null = null): EdgeDetail {
  return { kind, width, roadKey, roadName: null, widthSource: null, plannedWidth: null, planWidth: null, planCode: null, plannedSource: null, cornerId: 'x', length: 10, auto: false, road: null, registerWidth: null, edgesOnRoad: 1 };
}

describe('insertCorner', () => {
  it('gives both halves of a split edge its settings', () => {
    const road: EdgeInput = { kind: 'road', touched: true, roadKey: 'main:1' };
    const { parts, id } = insertCorner({ plot: square, edges: { a: road } }, 'a', [100.5702, 13.73]);
    expect(parts.plot.map((p) => p.id)).toEqual(['a', id, 'b', 'c', 'd']);
    expect(parts.edges[id]).toEqual(road);
    expect(parts.edges.a).toEqual(road);
  });
});

describe('mergeEdges', () => {
  it('keeps two untouched edges untouched', () => {
    expect(mergeEdges(undefined, undefined, detail('road', 12, 'k'), detail('neighbour'))).toEqual({ kind: 'auto', touched: false });
  });

  it('keeps road over neighbour', () => {
    const m = mergeEdges({ kind: 'neighbour', touched: true }, undefined, detail('neighbour'), detail('road', 10, 'main:1'));
    expect(m).toEqual({ kind: 'road', touched: true, roadKey: 'main:1' });
  });

  it('keeps the wider of two roads', () => {
    const m = mergeEdges({ kind: 'road', touched: true }, { kind: 'road', touched: true }, detail('road', 8, 'k8'), detail('road', 18, 'k18'));
    expect(m.roadKey).toBe('k18');
  });
});

describe('removeCorner', () => {
  it('merges the two edges onto the previous corner and refuses below three corners', () => {
    const details = [detail('neighbour'), detail('road', 12, 'k'), detail('neighbour'), detail('neighbour')];
    const out = removeCorner({ plot: square, edges: { b: { kind: 'road', touched: true, roadKey: 'k' } } }, 'b', details);
    expect(out.plot.map((p) => p.id)).toEqual(['a', 'c', 'd']);
    expect(out.edges.a).toEqual({ kind: 'road', touched: true, roadKey: 'k' });
    expect(out.edges.b).toBeUndefined();
    expect(removeCorner(out, 'a', details.slice(0, 3)).plot).toHaveLength(3);
  });
});

describe('nearNeighbour', () => {
  it('finds a corner under 0.3 m away, across the closing edge too', () => {
    const near = [...square, c('e', [100.57000001, 13.73])];
    expect(nearNeighbour(near, 'e', true)).toBe('a');
    expect(nearNeighbour(near, 'e', false)).toBeNull();
    expect(nearNeighbour(square, 'b', true)).toBeNull();
  });
});

describe('mergeCloseCorners', () => {
  const details = (n: number) => () => Array.from({ length: n }, () => detail('neighbour'));
  it('merges a duplicate corner that arrives from a link', () => {
    const plot = [square[0], c('dup', [100.57, 13.73]), square[1], square[2], square[3]];
    const out = mergeCloseCorners({ plot, edges: {} }, (p) => details(p.plot.length)());
    expect(out.plot.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('merges a near-duplicate between the last and the first corner, keeping the first', () => {
    const plot = [...square, c('end', [100.5700001, 13.7300001])];
    const out = mergeCloseCorners({ plot, edges: {} }, (p) => details(p.plot.length)());
    expect(out.plot.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('leaves a clean plot alone and never goes below three corners', () => {
    expect(mergeCloseCorners({ plot: square, edges: {} }, (p) => details(p.plot.length)()).plot).toBe(square);
    const tiny = [c('a', [100.57, 13.73]), c('b', [100.57, 13.73]), c('c', [100.57, 13.73]), c('d', [100.57, 13.73])];
    expect(mergeCloseCorners({ plot: tiny, edges: {} }, (p) => details(p.plot.length)()).plot.length).toBe(3);
  });
});

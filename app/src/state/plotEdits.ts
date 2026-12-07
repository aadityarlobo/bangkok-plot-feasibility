// Pure edits on the plot outline and its edge settings (SPEC 15.A). Edge settings are keyed by the
// start corner's id, so they survive inserting and removing corners.

import type { CaseInputs, Corner, EdgeInput, LngLat } from '../types';
import type { EdgeDetail } from '../data/resolve';
import { UNTOUCHED } from '../data/resolve';
import { distance, makeProjection } from '../data/geo';

export type PlotParts = Pick<CaseInputs, 'plot' | 'edges'>;

/** Corners closer than this merge when a drag ends. */
export const MERGE_DISTANCE_M = 0.3;

export function newCornerId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function cornersFrom(points: readonly LngLat[]): Corner[] {
  return points.map((at) => ({ id: newCornerId(), at: [at[0], at[1]] }));
}

export function moveCorner(corners: readonly Corner[], id: string, at: LngLat): Corner[] {
  return corners.map((c) => (c.id === id ? { id, at } : c));
}

/** Splits the edge starting at corner `afterId`; both halves keep its settings. */
export function insertCorner(parts: PlotParts, afterId: string, at: LngLat): { parts: PlotParts; id: string } {
  const i = parts.plot.findIndex((c) => c.id === afterId);
  if (i < 0) return { parts, id: afterId };
  const id = newCornerId();
  const plot = [...parts.plot.slice(0, i + 1), { id, at }, ...parts.plot.slice(i + 1)];
  const source = parts.edges[afterId];
  const edges = source ? { ...parts.edges, [id]: { ...source } } : parts.edges;
  return { parts: { plot, edges }, id };
}

const RANK: Record<EdgeDetail['kind'], number> = { road: 3, waterway: 2, neighbour: 1 };

/**
 * Settings for the edge left when two edges merge into one. Two untouched edges stay untouched;
 * otherwise road beats waterway beats neighbour, and of two roads the wider one wins.
 */
export function mergeEdges(a: EdgeInput | undefined, b: EdgeInput | undefined, da: EdgeDetail, db: EdgeDetail): EdgeInput {
  const ia = a ?? UNTOUCHED;
  const ib = b ?? UNTOUCHED;
  if (!ia.touched && !ib.touched) return UNTOUCHED;
  let win = RANK[da.kind] >= RANK[db.kind] ? da : db;
  if (da.kind === 'road' && db.kind === 'road') win = (db.width ?? -1) > (da.width ?? -1) ? db : da;
  const waters = [ia.waterWidth, ib.waterWidth].filter((w): w is number => w !== undefined);
  const merged: EdgeInput = { kind: win.kind, touched: true, roadKey: win.kind === 'road' ? win.roadKey : null };
  if (waters.length) merged.waterWidth = Math.max(...waters);
  return merged;
}

/** Removes a corner of a closed plot, merging its two edges. Refuses below three corners. */
export function removeCorner(parts: PlotParts, id: string, details: readonly EdgeDetail[]): PlotParts {
  const n = parts.plot.length;
  const i = parts.plot.findIndex((c) => c.id === id);
  if (i < 0 || n <= 3) return parts;
  const prev = parts.plot[(i - 1 + n) % n];
  const edges = { ...parts.edges };
  const merged = details.length === n ? mergeEdges(edges[prev.id], edges[id], details[(i - 1 + n) % n], details[i]) : (edges[prev.id] ?? UNTOUCHED);
  delete edges[id];
  edges[prev.id] = merged;
  return { plot: parts.plot.filter((c) => c.id !== id), edges };
}

/** Id of a corner's neighbour closer than MERGE_DISTANCE_M, if any. */
export function nearNeighbour(corners: readonly Corner[], id: string, closed: boolean): string | null {
  const n = corners.length;
  const i = corners.findIndex((c) => c.id === id);
  if (i < 0 || n < 2) return null;
  const proj = makeProjection(corners[i].at);
  const here = proj.toXY(corners[i].at);
  const candidates = [i - 1, i + 1].filter((j) => closed || (j >= 0 && j < n)).map((j) => corners[(j + n) % n]);
  const near = candidates.find((c) => c.id !== id && distance(here, proj.toXY(c.at)) < MERGE_DISTANCE_M);
  return near ? near.id : null;
}

/**
 * Merges every pair of neighbouring corners closer than MERGE_DISTANCE_M (a link can carry them; a drag
 * merges on release). Keeps at least three corners. `detailsFor` resolves the edges of a plot, so the
 * merged edge keeps road over neighbour and the wider width.
 */
export function mergeCloseCorners(parts: PlotParts, detailsFor: (parts: PlotParts) => readonly EdgeDetail[]): PlotParts {
  let out = parts;
  for (let guard = parts.plot.length; guard > 0 && out.plot.length > 3; guard--) {
    const near = out.plot.find((c) => nearNeighbour(out.plot, c.id, true) !== null);
    if (!near) break;
    const other = nearNeighbour(out.plot, near.id, true);
    // Remove the later of the two corners, so the first corner of the outline stays where it was.
    const i = out.plot.findIndex((c) => c.id === near.id);
    const j = out.plot.findIndex((c) => c.id === other);
    const later = i === 0 ? j : j === 0 ? i : j === (i + 1) % out.plot.length ? j : i;
    const drop = out.plot[later].id;
    out = removeCorner(out, drop, detailsFor(out));
  }
  return out;
}

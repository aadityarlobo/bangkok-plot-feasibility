// Corner snapping for drawing a plot: pulls a corner onto the survey lines most true plot corners lie on.
// Pure: no React, map or DOM. Build the index once per site; snapPoint is cheap enough for every pointer move.
//
// RULES, as implemented (T = toleranceM; every distance is measured in metres from the raw point)
//
// Candidates
//   C1  Survey corners within 0.6 T: corners of road surface polygons (kind 'road-edge', label "Road corner")
//       and of buildings ('building-corner'). A corner is a vertex kept after simplifying the outline
//       (Douglas-Peucker 0.5 m, then dropping vertices that turn less than 10 degrees), so the many tiny
//       vertices of rounded kerbs do not each count as a corner. Corners beyond 0.6 T never snap as corners
//       (the edges that meet there still can).
//   C2  Plot corners within 0.6 T (needs context.ring; 'plot-corner'): every corner of the ring except the
//       one being moved and its neighbours (when placing a new corner: except the last placed corner, so the
//       first corner is the closing target).
//   E1  Nearest point on a road surface edge within T ('road-edge').
//   E2  Nearest point on a legal road line within T ('road-line'): the centreline offset to each side by
//       half the legal road-reserve width (RoadFeature.width). Roads with no legal width have no legal line
//       (the carriageway width is not a legal line). A point on an offset segment that falls inside that
//       road's own reserve (the inside of a bend) is discarded.
//   E3  Nearest point on a building edge within T ('building-edge').
//   G   Guides (needs context.ring with at least two other corners; 'right-angle'): on each side of the
//       moving corner, the line through the neighbour corner that makes a right angle with the neighbour's
//       other edge, and the line that continues that edge straight on (only forwards, never doubling back).
//       G1  a guide line crossed with a survey edge from E1-E3 (slide along the edge to the guide);
//       G2  the crossing of a guide line from one side with one from the other side;
//       G3  the nearest point on one guide line.
//       Each guide point must itself be within T.
//
// Choice, first rule that has a candidate wins
//   1. Corners (C1 and C2 together): the nearest. A corner within 0.6 T beats any edge and any guide.
//   2. Guides, only when no survey candidate (C1, E1-E3) is within T / 2: G1 (road edge before building
//      edge, then nearest), then G2 (nearest), then G3 (nearest).
//   3. Edges: road (E1, E2) before building (E3); the nearest within each group.
//   4. Nothing: null.
//   Exact ties (within 1e-9 m) go to the kind order plot corner, road corner, building corner, road edge,
//   legal road line, building edge, then to the earlier item in the input; so results are deterministic.
//
// Never farther than T: candidates are compared against T * (1 - 2e-4), which absorbs the scale error of the
// one flat projection used for the whole site (under 1e-4 within about 2.5 km of its centre).
// No antimeridian or pole handling: the site is one Bangkok zone at 100.5 E, 13.7 N.

import type { BuildingFeature, LngLat, RoadFeature, SiteData } from '../types';
import { bboxCentre, makeProjection, pointInRing, type Projection, type XY } from '../data/geo';
import { shownRoadName } from '../data/placeNames';
import { buildGrid, makeFrame, visit, type Grid } from './grid';
import { openRingIndices, simplifyRing } from './simplify';

export type SnapKind = 'road-edge' | 'road-line' | 'building-corner' | 'building-edge' | 'plot-corner' | 'right-angle';

export interface SnapResult {
  at: LngLat;
  kind: SnapKind;
  /** Metres from the raw point. */
  distance: number;
  /** Plain words for a label near the cursor, e.g. "Road edge, Sukhumvit Soi 49". */
  label: string;
}

export interface SnapContext {
  /** The plot's corners in order, not closed (the first corner is not repeated). */
  ring?: readonly LngLat[];
  /** Index in `ring` of the corner being dragged. Omit while placing a new corner after the last one. */
  movingIndex?: number;
  /**
   * Whether the ring wraps around (last corner joins the first). Defaults to true when dragging and is always
   * treated as true while placing (the new corner sits between the last and the first corner).
   */
  closed?: boolean;
}

declare const opaque: unique symbol;
/** Built once per site by buildSnapIndex. Treat as opaque. */
export interface SnapIndex {
  readonly [opaque]: true;
}

/** Corner simplification (also used for "start from this building"). */
export const SIMPLIFY_M = 0.5;
export const SIMPLIFY_TURN_DEG = 10;
/** Share of the tolerance within which a corner snaps. */
export const CORNER_SHARE = 0.6;
/** Share of the tolerance inside which any survey candidate switches the guides off. */
export const GUIDE_SHARE = 0.5;
const TOL_FACTOR = 1 - 2e-4;
const CELL_M = 10;
const NAME_REACH_M = 30;
const TIE = 1e-9;

const SEG_ROAD = 0;
const SEG_LINE = 1;
const SEG_BUILDING = 2;
const PT_ROAD = 0;
const PT_BUILDING = 1;

interface Index extends SnapIndex {
  proj: Projection;
  roads: readonly RoadFeature[];
  /** Survey edges [ax, ay, bx, by]; kind SEG_*; owner = road index for SEG_LINE. */
  segs: Float64Array;
  segKind: Uint8Array;
  segOwner: Int32Array;
  segGrid: Grid;
  /** Survey corners [x, y]; kind PT_*. */
  pts: Float64Array;
  ptKind: Uint8Array;
  ptGrid: Grid;
  /** Centreline segments of every road, for road names and the reserve check. */
  centre: Float64Array;
  centreOwner: Int32Array;
  centreGrid: Grid;
  buildings: readonly BuildingFeature[];
  /** Building outer rings in metres, open. */
  bOuter: XY[][];
  bHoles: XY[][][];
  bArea: Float64Array;
  bGrid: Grid;
  /** Largest reach of the reserve check, metres. */
  maxHalfWidth: number;
}

/** A growable Float64Array. */
class Buf {
  private a = new Float64Array(1024);
  length = 0;
  private room(k: number): void {
    if (this.length + k <= this.a.length) return;
    const b = new Float64Array(Math.max(this.a.length * 2, this.length + k));
    b.set(this.a);
    this.a = b;
  }
  push2(x: number, y: number): void {
    this.room(2);
    this.a[this.length++] = x;
    this.a[this.length++] = y;
  }
  push4(x0: number, y0: number, x1: number, y1: number): void {
    this.room(4);
    this.a[this.length++] = x0;
    this.a[this.length++] = y0;
    this.a[this.length++] = x1;
    this.a[this.length++] = y1;
  }
  done(): Float64Array {
    return this.a.slice(0, this.length);
  }
}

function legalHalfWidth(road: RoadFeature): number | null {
  return road.width !== null && road.width > 0 ? road.width / 2 : null;
}

function boxesOfSegs(segs: Float64Array, pad = 0): Float64Array {
  const n = segs.length / 4;
  const out = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) {
    const ax = segs[i * 4];
    const ay = segs[i * 4 + 1];
    const bx = segs[i * 4 + 2];
    const by = segs[i * 4 + 3];
    out[i * 4] = Math.min(ax, bx) - pad;
    out[i * 4 + 1] = Math.min(ay, by) - pad;
    out[i * 4 + 2] = Math.max(ax, bx) + pad;
    out[i * 4 + 3] = Math.max(ay, by) + pad;
  }
  return out;
}

function ringArea(r: readonly XY[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

/**
 * Builds the snapping index. `roadAreas` are the road surface polygons (outer ring then holes), which are not part
 * of SiteData: the loader returns them beside it (SiteBundle.roadAreas). Without them there are no road-edge snaps.
 */
export function buildSnapIndex(
  site: Pick<SiteData, 'zone' | 'roads' | 'buildings'>,
  roadAreas: readonly (readonly (readonly LngLat[])[])[] = [],
): SnapIndex {
  const zonePts = site.zone.polygons.flatMap((p) => p[0] ?? []);
  const allPts = zonePts.length ? zonePts : [...site.roads.flatMap((r) => r.lines.flat()), ...site.buildings.flatMap((b) => b.rings[0] ?? [])];
  const proj = makeProjection(allPts.length ? bboxCentre(allPts) : [0, 0]);

  const segs = new Buf();
  const segKind: number[] = [];
  const segOwner: number[] = [];
  const pts = new Buf();
  const ptKind: number[] = [];

  const addRing = (ringLL: readonly LngLat[], segK: number, ptK: number, owner: number): XY[] => {
    const xyAll = ringLL.map(proj.toXY);
    const ring = openRingIndices(xyAll).map((i) => xyAll[i]);
    if (ring.length < 2) return ring;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (ring.length === 2 && i === 1) break;
      segs.push4(a[0], a[1], b[0], b[1]);
      segKind.push(segK);
      segOwner.push(owner);
    }
    if (ring.length >= 3) {
      for (const k of simplifyRing(ring, SIMPLIFY_M, SIMPLIFY_TURN_DEG)) {
        pts.push2(ring[k][0], ring[k][1]);
        ptKind.push(ptK);
      }
    }
    return ring;
  };

  roadAreas.forEach((poly, pi) => {
    for (const r of poly) addRing(r, SEG_ROAD, PT_ROAD, pi);
  });

  const bOuter: XY[][] = [];
  const bHoles: XY[][][] = [];
  const bArea: number[] = [];
  const bBoxes = new Buf();
  site.buildings.forEach((b, bi) => {
    const rings = b.rings.map((r) => addRing(r, SEG_BUILDING, PT_BUILDING, bi));
    const outer = rings[0] ?? [];
    bOuter.push(outer);
    bHoles.push(rings.slice(1));
    bArea.push(outer.length >= 3 ? ringArea(outer) : 0);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (outer.length === 0) minX = minY = maxX = maxY = NaN;
    bBoxes.push4(minX, minY, maxX, maxY);
  });

  const centre = new Buf();
  const centreOwner: number[] = [];
  let maxHalfWidth = 0;
  site.roads.forEach((road, ri) => {
    const half = legalHalfWidth(road);
    if (half !== null && half > maxHalfWidth) maxHalfWidth = half;
    for (const line of road.lines) {
      const xy = line.map(proj.toXY);
      for (let i = 0; i + 1 < xy.length; i++) {
        const a = xy[i];
        const b = xy[i + 1];
        centre.push4(a[0], a[1], b[0], b[1]);
        centreOwner.push(ri);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (half === null || len === 0) continue;
        const nx = (-(b[1] - a[1]) / len) * half;
        const ny = ((b[0] - a[0]) / len) * half;
        for (const s of [1, -1]) {
          segs.push4(a[0] + s * nx, a[1] + s * ny, b[0] + s * nx, b[1] + s * ny);
          segKind.push(SEG_LINE);
          segOwner.push(ri);
        }
      }
    }
  });

  const segArr = segs.done();
  const ptArr = pts.done();
  const centreArr = centre.done();
  const bBoxArr = bBoxes.done();

  // One frame for every grid: the union of all boxes.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (arr: Float64Array) => {
    for (let i = 0; i < arr.length; i += 2) {
      const x = arr[i];
      const y = arr[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  };
  grow(segArr);
  grow(ptArr);
  grow(centreArr);
  grow(bBoxArr);
  const frame = makeFrame(minX, minY, maxX, maxY, CELL_M);
  const ptBoxes = new Float64Array((ptArr.length / 2) * 4);
  for (let i = 0; i < ptArr.length / 2; i++) {
    ptBoxes[i * 4] = ptBoxes[i * 4 + 2] = ptArr[i * 2];
    ptBoxes[i * 4 + 1] = ptBoxes[i * 4 + 3] = ptArr[i * 2 + 1];
  }

  const index: Omit<Index, typeof opaque> = {
    proj,
    roads: site.roads,
    segs: segArr,
    segKind: Uint8Array.from(segKind),
    segOwner: Int32Array.from(segOwner),
    segGrid: buildGrid(frame, boxesOfSegs(segArr), segArr.length / 4),
    pts: ptArr,
    ptKind: Uint8Array.from(ptKind),
    ptGrid: buildGrid(frame, ptBoxes, ptArr.length / 2),
    centre: centreArr,
    centreOwner: Int32Array.from(centreOwner),
    centreGrid: buildGrid(frame, boxesOfSegs(centreArr), centreArr.length / 4),
    buildings: site.buildings,
    bOuter,
    bHoles,
    bArea: Float64Array.from(bArea),
    bGrid: buildGrid(frame, bBoxArr, bBoxArr.length / 4),
    maxHalfWidth,
  };
  return index as Index;
}

// ---------------------------------------------------------------------------------------------------------------
// Query

interface Cand {
  x: number;
  y: number;
  d: number;
  /** Tie order: lower wins. */
  rank: number;
  /** Input order, for ties. */
  item: number;
  kind: SnapKind;
  label: () => string;
  /** Exact output position, when it must not go through the projection (plot corners). */
  at?: LngLat;
}

interface Best {
  c: Cand | null;
}

const RANK_PLOT = 0;
const RANK_ROAD_CORNER = 1;
const RANK_BUILDING_CORNER = 2;
const RANK_ROAD_EDGE = 3;
const RANK_ROAD_LINE = 4;
const RANK_BUILDING_EDGE = 5;

function offer(best: Best, c: Cand): void {
  if (better(c, best.c)) best.c = c;
}

function better(a: Cand, b: Cand | null): boolean {
  if (!b) return true;
  if (a.d < b.d - TIE) return true;
  if (a.d > b.d + TIE) return false;
  if (a.rank !== b.rank) return a.rank < b.rank;
  return a.item < b.item;
}

interface Hit {
  seg: number;
  x: number;
  y: number;
  d: number;
}

function nearestOnSeg(s: Float64Array, i: number, px: number, py: number): { x: number; y: number; d: number } {
  const ax = s[i * 4];
  const ay = s[i * 4 + 1];
  const dx = s[i * 4 + 2] - ax;
  const dy = s[i * 4 + 3] - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, d: Math.hypot(px - x, py - y) };
}

/** Distance from a point to road `owner`'s centreline, looking only within `reach` metres. */
function centreDistance(ix: Index, owner: number, px: number, py: number, reach: number): number {
  let best = Infinity;
  visit(ix.centreGrid, px - reach, py - reach, px + reach, py + reach, (k) => {
    if (ix.centreOwner[k] !== owner) return;
    const d = nearestOnSeg(ix.centre, k, px, py).d;
    if (d < best) best = d;
  });
  return best;
}

/** Name of the nearest named road centreline within reach of a point, for labels. */
function roadNameNear(ix: Index, px: number, py: number): string | null {
  let best = NAME_REACH_M;
  let bestK = -1;
  visit(ix.centreGrid, px - NAME_REACH_M, py - NAME_REACH_M, px + NAME_REACH_M, py + NAME_REACH_M, (k) => {
    if (ix.roads[ix.centreOwner[k]].name === null) return;
    const d = nearestOnSeg(ix.centre, k, px, py).d;
    if (d < best - TIE || (Math.abs(d - best) <= TIE && bestK >= 0 && k < bestK)) {
      best = d;
      bestK = k;
    }
  });
  return bestK < 0 ? null : shownRoadName(ix.roads[ix.centreOwner[bestK]].name);
}

function withName(base: string, name: string | null): string {
  return name ? `${base}, ${name}` : base;
}

function edgeLabel(ix: Index, seg: number, x: number, y: number): string {
  const k = ix.segKind[seg];
  if (k === SEG_ROAD) return withName('Road edge', roadNameNear(ix, x, y));
  if (k === SEG_LINE) {
    const road = ix.roads[ix.segOwner[seg]];
    return `${withName('Legal road line', shownRoadName(road.name))} (${road.width} m reserve)`;
  }
  return 'Building edge';
}

const SEG_KIND: Record<number, SnapKind> = { [SEG_ROAD]: 'road-edge', [SEG_LINE]: 'road-line', [SEG_BUILDING]: 'building-edge' };
const SEG_RANK: Record<number, number> = { [SEG_ROAD]: RANK_ROAD_EDGE, [SEG_LINE]: RANK_ROAD_LINE, [SEG_BUILDING]: RANK_BUILDING_EDGE };

interface GuideLine {
  px: number;
  py: number;
  /** Unit direction. */
  vx: number;
  vy: number;
  /** Straight-on guides only accept points ahead of the neighbour. */
  forwardOnly: boolean;
  right: boolean;
  side: number;
}

function guideLines(ring: readonly XY[], moving: number | undefined, closed: boolean): GuideLine[] {
  // Work on the ring as it will be, with the moving corner at position m.
  let r: (XY | null)[];
  let m: number;
  let wrap: boolean;
  if (moving === undefined) {
    r = [...ring, null];
    m = ring.length;
    wrap = true;
  } else {
    r = ring.slice();
    r[moving] = null;
    m = moving;
    wrap = closed;
  }
  const n = r.length;
  const at = (i: number): XY | null => {
    if (i < 0 || i >= n) {
      if (!wrap) return null;
      i = ((i % n) + n) % n;
    }
    return i === m ? null : r[i];
  };
  const lines: GuideLine[] = [];
  for (const [side, step] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const nb = at(m + step);
    const far = at(m + 2 * step);
    if (!nb || !far || n < 3) continue;
    const ux = nb[0] - far[0];
    const uy = nb[1] - far[1];
    const len = Math.hypot(ux, uy);
    if (len < 1e-6) continue;
    lines.push({ px: nb[0], py: nb[1], vx: -uy / len, vy: ux / len, forwardOnly: false, right: true, side });
    lines.push({ px: nb[0], py: nb[1], vx: ux / len, vy: uy / len, forwardOnly: true, right: false, side });
  }
  return lines;
}

function guideOk(g: GuideLine, x: number, y: number): boolean {
  return !g.forwardOnly || (x - g.px) * g.vx + (y - g.py) * g.vy > 1e-6;
}

function guideName(g: GuideLine): string {
  return g.right ? 'Right angle' : 'Straight line';
}

function pairName(a: GuideLine, b: GuideLine): string {
  if (a.right && b.right) return 'Right angle on both sides';
  if (!a.right && !b.right) return 'Straight line on both sides';
  return 'Right angle and straight line';
}

export function snapPoint(index: SnapIndex, raw: LngLat, toleranceM: number, context?: SnapContext): SnapResult | null {
  if (!(toleranceM > 0) || !Number.isFinite(raw[0]) || !Number.isFinite(raw[1])) return null;
  const ix = index as Index;
  const T = toleranceM * TOL_FACTOR;
  const cornerT = toleranceM * CORNER_SHARE * TOL_FACTOR;
  const guideT = toleranceM * GUIDE_SHARE;
  const [px, py] = ix.proj.toXY(raw);
  const result = (c: Cand): SnapResult => ({ at: c.at ?? ix.proj.toLngLat([c.x, c.y]), kind: c.kind, distance: c.d, label: c.label() });

  // Rule 1: corners, survey (C1) and plot (C2) together.
  const corner: Best = { c: null };
  visit(ix.ptGrid, px - cornerT, py - cornerT, px + cornerT, py + cornerT, (k) => {
    const x = ix.pts[k * 2];
    const y = ix.pts[k * 2 + 1];
    const d = Math.hypot(x - px, y - py);
    if (d > cornerT) return;
    const road = ix.ptKind[k] === PT_ROAD;
    offer(corner, {
      x,
      y,
      d,
      rank: road ? RANK_ROAD_CORNER : RANK_BUILDING_CORNER,
      item: k,
      kind: road ? 'road-edge' : 'building-corner',
      label: road ? () => withName('Road corner', roadNameNear(ix, x, y)) : () => 'Building corner',
    });
  });
  const ring = context?.ring;
  const moving = context?.movingIndex;
  const closed = moving === undefined ? true : (context?.closed ?? true);
  const ringXY = ring ? ring.map(ix.proj.toXY) : null;
  if (ring && ringXY) {
    const n = ring.length;
    const excluded = new Set<number>();
    if (moving === undefined) excluded.add(n - 1);
    else {
      excluded.add(moving);
      if (moving - 1 >= 0 || closed) excluded.add((moving - 1 + n) % n);
      if (moving + 1 < n || closed) excluded.add((moving + 1) % n);
    }
    for (let i = 0; i < n; i++) {
      if (excluded.has(i)) continue;
      const [x, y] = ringXY[i];
      const d = Math.hypot(x - px, y - py);
      if (d > cornerT) continue;
      const first = moving === undefined && i === 0;
      offer(corner, {
        x,
        y,
        d,
        rank: RANK_PLOT,
        item: i,
        kind: 'plot-corner',
        // The plot's own coordinates, exactly, so closing lands on the same corner.
        at: [ring[i][0], ring[i][1]],
        label: () => (first ? 'First corner, closes the plot' : `Plot corner ${i + 1}`),
      });
    }
  }
  if (corner.c) return result(corner.c);

  // Edges (E1-E3).
  const guidesWanted = ringXY !== null && ringXY.length >= 2;
  const hits: Hit[] = [];
  const road: Best = { c: null };
  const building: Best = { c: null };
  let edgeNear = false;
  visit(ix.segGrid, px - T, py - T, px + T, py + T, (k) => {
    const h = nearestOnSeg(ix.segs, k, px, py);
    if (h.d > T) return;
    const kind = ix.segKind[k];
    if (kind === SEG_LINE) {
      const half = legalHalfWidth(ix.roads[ix.segOwner[k]]) ?? 0;
      if (centreDistance(ix, ix.segOwner[k], h.x, h.y, half + 1) < half - 0.01) return;
    }
    if (h.d <= guideT) edgeNear = true;
    if (guidesWanted) hits.push({ seg: k, x: h.x, y: h.y, d: h.d });
    offer(kind === SEG_BUILDING ? building : road, {
      x: h.x,
      y: h.y,
      d: h.d,
      rank: SEG_RANK[kind],
      item: k,
      kind: SEG_KIND[kind],
      label: () => edgeLabel(ix, k, h.x, h.y),
    });
  });

  // Rule 2: guides, only when no survey candidate is within T / 2 (a corner would have won above).
  if (guidesWanted && ringXY && !edgeNear) {
    const lines = guideLines(ringXY, moving, closed);
    if (lines.length) {
      const pick = guideOnEdge(ix, lines, hits, px, py, T) ?? guidePoint(lines, px, py, T);
      if (pick) return result(pick);
    }
  }

  // Rule 3: edges, road before building.
  const edge = road.c ?? building.c;
  return edge ? result(edge) : null;
}

/** G1: a guide line crossed with a survey edge within T; road edges before building edges, then nearest. */
function guideOnEdge(ix: Index, lines: readonly GuideLine[], hits: readonly Hit[], px: number, py: number, T: number): Cand | null {
  const roadPick: Best = { c: null };
  const buildingPick: Best = { c: null };
  for (const h of hits) {
    const s = h.seg;
    const ax = ix.segs[s * 4];
    const ay = ix.segs[s * 4 + 1];
    const ex = ix.segs[s * 4 + 2] - ax;
    const ey = ix.segs[s * 4 + 3] - ay;
    for (let gi = 0; gi < lines.length; gi++) {
      const g = lines[gi];
      const den = ex * g.vy - ey * g.vx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((g.px - ax) * g.vy - (g.py - ay) * g.vx) / den;
      if (t < 0 || t > 1) continue;
      const x = ax + t * ex;
      const y = ay + t * ey;
      const d = Math.hypot(x - px, y - py);
      if (d > T || !guideOk(g, x, y)) continue;
      offer(ix.segKind[s] === SEG_BUILDING ? buildingPick : roadPick, {
        x,
        y,
        d,
        rank: SEG_RANK[ix.segKind[s]],
        item: s * 8 + gi,
        kind: 'right-angle',
        label: () => {
          const e = edgeLabel(ix, s, x, y);
          return `${guideName(g)} on ${e.charAt(0).toLowerCase()}${e.slice(1)}`;
        },
      });
    }
  }
  return roadPick.c ?? buildingPick.c;
}

/** G2 then G3: the crossing of guides from the two sides, else the nearest point on one guide line. */
function guidePoint(lines: readonly GuideLine[], px: number, py: number, T: number): Cand | null {
  const g2: Best = { c: null };
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i];
      const b = lines[j];
      if (a.side === b.side) continue;
      const den = a.vx * b.vy - a.vy * b.vx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((b.px - a.px) * b.vy - (b.py - a.py) * b.vx) / den;
      const x = a.px + t * a.vx;
      const y = a.py + t * a.vy;
      const d = Math.hypot(x - px, y - py);
      if (d > T || !guideOk(a, x, y) || !guideOk(b, x, y)) continue;
      offer(g2, { x, y, d, rank: 0, item: i * 8 + j, kind: 'right-angle', label: () => pairName(a, b) });
    }
  }
  if (g2.c) return g2.c;
  const g3: Best = { c: null };
  lines.forEach((g, i) => {
    const t = (px - g.px) * g.vx + (py - g.py) * g.vy;
    const x = g.px + t * g.vx;
    const y = g.py + t * g.vy;
    const d = Math.hypot(x - px, y - py);
    if (d > T || !guideOk(g, x, y)) return;
    offer(g3, { x, y, d, rank: g.right ? 0 : 1, item: i, kind: 'right-angle', label: () => guideName(g) });
  });
  return g3.c;
}

// ---------------------------------------------------------------------------------------------------------------
// Start from a building

/**
 * The survey outline of the building under `at`, simplified (Douglas-Peucker 0.5 m, near-collinear corners
 * removed), as corners in order, not closed. The kept corners are exact survey vertices. When buildings overlap,
 * the smallest one wins. Null when the point is on no building or in a courtyard (hole).
 */
export function outlineOfBuildingAt(index: SnapIndex, at: LngLat): LngLat[] | null {
  const b = buildingIndexAt(index, at);
  return b < 0 ? null : outlineOfBuilding(index, b);
}

/** Which building `at` falls on (position in the site's building list; the smallest when they overlap), or -1. */
export function buildingIndexAt(index: SnapIndex, at: LngLat): number {
  const ix = index as Index;
  const [px, py] = ix.proj.toXY(at);
  const p: XY = [px, py];
  let best = -1;
  visit(ix.bGrid, px, py, px, py, (b) => {
    const outer = ix.bOuter[b];
    if (outer.length < 3 || !pointInRing(p, outer)) return;
    if (ix.bHoles[b].some((h) => h.length >= 3 && pointInRing(p, h))) return;
    if (best < 0 || ix.bArea[b] < ix.bArea[best] - TIE || (Math.abs(ix.bArea[b] - ix.bArea[best]) <= TIE && b < best)) best = b;
  });
  return best;
}

/** The simplified survey outline of building `b` (see outlineOfBuildingAt). */
export function outlineOfBuilding(index: SnapIndex, b: number): LngLat[] {
  const ix = index as Index;
  const outer = ix.bOuter[b];
  const keep = simplifyRing(outer, SIMPLIFY_M, SIMPLIFY_TURN_DEG);
  const kept = keep.length >= 3 ? keep : outer.map((_, i) => i);
  // Map back to the survey's own lon/lat values (the open ring in metres was built from the same vertices in order).
  const ll = ix.buildings[b].rings[0];
  const llOpen = openRingIndices(ll.map(ix.proj.toXY)).map((i) => ll[i]);
  return kept.map((i) => [llOpen[i][0], llOpen[i][1]] as LngLat);
}

// ---------------------------------------------------------------------------------------------------------------
// Start from the road
//
// RULES, as implemented (R = reachM)
//   R1  The start of a frontage snaps only to roads: the legal road line (E2 above) of a road with a legal width,
//       or the surveyed road surface edge (E1) where the nearest road centreline (within 30 m) has no legal width.
//       A surface edge whose nearest road has a legal width is skipped: that road's legal line is the plot line.
//       A surface edge with no road centreline within 30 m is skipped (no road to face).
//   R2  The nearest candidate within R wins; exact ties go to the legal line, then to the earlier item.
//   R3  While the frontage is pulled, its end follows the same road, the same kind of line and the same side as
//       the start, wherever the pointer goes: the nearest point on those lines within TRACK_REACH_M of the start.
//       "Same side": measured against the road's centreline, walked outwards from the start along its connected
//       segments so that each segment's direction agrees with the start's (line pieces drawn the other way round
//       are turned); a candidate is on the start's side when its middle lies on that side of its nearest such
//       centreline segment. Candidates nearest to a centreline piece not connected to the start's are left out.
//   R4  The frontage is the straight line between the two snapped points. Where the road line between them
//       strays more than BEND_M from that straight line, the result says the road bends.

/** How far along a road a frontage end may be followed from its start, m. */
export const TRACK_REACH_M = 300;
/** A road line straying more than this from the straight frontage counts as a bend, m. */
export const BEND_M = 0.5;
const ROAD_OWNER_REACH_M = 30;

export interface RoadStart {
  at: LngLat;
  kind: 'road-line' | 'road-edge';
  /** The road faced, as in the site's road list. */
  road: RoadFeature;
  /** Metres from the raw point. */
  distance: number;
  label: string;
}

/** Index of the road whose centreline is nearest a point, within `reach` metres; -1 when none. */
function nearestRoadIndex(ix: Index, px: number, py: number, reach: number): number {
  let best = reach;
  let bestK = -1;
  visit(ix.centreGrid, px - reach, py - reach, px + reach, py + reach, (k) => {
    const d = nearestOnSeg(ix.centre, k, px, py).d;
    if (d < best - TIE || (Math.abs(d - best) <= TIE && bestK >= 0 && k < bestK)) {
      best = d;
      bestK = k;
    }
  });
  return bestK < 0 ? -1 : ix.centreOwner[bestK];
}

/** True when a legal-line hit falls inside its own road's reserve (the inside of a bend). */
function insideReserve(ix: Index, seg: number, x: number, y: number): boolean {
  const half = legalHalfWidth(ix.roads[ix.segOwner[seg]]) ?? 0;
  return centreDistance(ix, ix.segOwner[seg], x, y, half + 1) < half - 0.01;
}

/** The road a road-surface segment point belongs to, when it is a road with no legal width; else -1. */
function surfaceRoad(ix: Index, x: number, y: number): number {
  const r = nearestRoadIndex(ix, x, y, ROAD_OWNER_REACH_M);
  return r >= 0 && legalHalfWidth(ix.roads[r]) === null ? r : -1;
}

function roadStartLabel(ix: Index, kind: RoadStart['kind'], r: number): string {
  const road = ix.roads[r];
  const name = shownRoadName(road.name);
  return kind === 'road-line' ? `${withName('Legal road line', name)} (${road.width} m reserve)` : withName('Road edge', name);
}

/** Where a frontage may start near `raw` (rules R1 and R2), or null when no road is within reach. */
export function snapToRoad(index: SnapIndex, raw: LngLat, reachM: number): RoadStart | null {
  if (!(reachM > 0) || !Number.isFinite(raw[0]) || !Number.isFinite(raw[1])) return null;
  const ix = index as Index;
  const T = reachM * TOL_FACTOR;
  const [px, py] = ix.proj.toXY(raw);
  let best: { x: number; y: number; d: number; rank: number; seg: number; road: number; kind: RoadStart['kind'] } | null = null;
  visit(ix.segGrid, px - T, py - T, px + T, py + T, (k) => {
    const kind = ix.segKind[k];
    if (kind === SEG_BUILDING) return;
    const h = nearestOnSeg(ix.segs, k, px, py);
    if (h.d > T) return;
    const rank = kind === SEG_LINE ? 0 : 1;
    if (best && (h.d > best.d + TIE || (Math.abs(h.d - best.d) <= TIE && (rank > best.rank || (rank === best.rank && k >= best.seg))))) return;
    let road: number;
    if (kind === SEG_LINE) {
      if (insideReserve(ix, k, h.x, h.y)) return;
      road = ix.segOwner[k];
    } else {
      road = surfaceRoad(ix, h.x, h.y);
      if (road < 0) return;
    }
    best = { x: h.x, y: h.y, d: h.d, rank, seg: k, road, kind: kind === SEG_LINE ? 'road-line' : 'road-edge' };
  });
  const b = best as { x: number; y: number; d: number; road: number; kind: RoadStart['kind'] } | null;
  if (!b) return null;
  return { at: ix.proj.toLngLat([b.x, b.y]), kind: b.kind, road: ix.roads[b.road], distance: b.d, label: roadStartLabel(ix, b.kind, b.road) };
}

declare const trackBrand: unique symbol;
/** The road line a frontage follows, made once when the frontage starts. Treat as opaque. */
export interface RoadTrack {
  readonly [trackBrand]: true;
  readonly start: RoadStart;
  /** A point 1 m from the start, straight away from the road's centreline: the side the plot lies on. */
  readonly inward: LngLat;
}

interface Track extends RoadTrack {
  ix: Index;
  sx: number;
  sy: number;
  /** Candidate segments [ax, ay, bx, by] in the index's metres. */
  segs: Float64Array;
  /** Index segment ids, for the reserve check on legal lines. */
  ids: Int32Array;
}

/**
 * The road's centreline segments near a point, each with a direction sign that agrees with the start segment's
 * along the connected line (rule R3's "same side"). Segments not connected to the start segment are left out.
 */
function orientedCentre(ix: Index, r: number, sx: number, sy: number, reach: number): Map<number, number> {
  const segs: number[] = [];
  const seen = new Set<number>();
  visit(ix.centreGrid, sx - reach, sy - reach, sx + reach, sy + reach, (k) => {
    if (seen.has(k) || ix.centreOwner[k] !== r) return;
    seen.add(k);
    segs.push(k);
  });
  const c = ix.centre;
  const key = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const at = new Map<string, number[]>();
  for (const k of segs) {
    for (const end of [0, 1]) {
      const kk = key(c[k * 4 + end * 2], c[k * 4 + end * 2 + 1]);
      const list = at.get(kk);
      if (list) list.push(k * 2 + end);
      else at.set(kk, [k * 2 + end]);
    }
  }
  let k0 = -1;
  let d0 = Infinity;
  for (const k of segs) {
    const d = nearestOnSeg(c, k, sx, sy).d;
    if (d < d0) {
      d0 = d;
      k0 = k;
    }
  }
  const orient = new Map<number, number>();
  if (k0 < 0) return orient;
  orient.set(k0, 1);
  const queue = [k0];
  while (queue.length) {
    const k = queue.pop() as number;
    const o = orient.get(k) as number;
    for (const end of [0, 1]) {
      for (const other of at.get(key(c[k * 4 + end * 2], c[k * 4 + end * 2 + 1])) ?? []) {
        const j = other >> 1;
        if (orient.has(j)) continue;
        // Joined end to start (or start to end): same direction; end to end or start to start: turned.
        orient.set(j, (other & 1) !== end ? o : -o);
        queue.push(j);
      }
    }
  }
  return orient;
}

/** Which side of the oriented centreline a point lies on: 1, -1, or 0 when no connected segment is near. */
function sideOf(ix: Index, orient: Map<number, number>, x: number, y: number): number {
  const c = ix.centre;
  let best = -1;
  let bd = Infinity;
  for (const k of orient.keys()) {
    const d = nearestOnSeg(c, k, x, y).d;
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  if (best < 0) return 0;
  const ax = c[best * 4];
  const ay = c[best * 4 + 1];
  const cr = (c[best * 4 + 2] - ax) * (y - ay) - (c[best * 4 + 3] - ay) * (x - ax);
  return Math.sign(cr) * (orient.get(best) as number);
}

/** Makes the road line a frontage from `start` follows (rule R3). */
export function roadTrack(index: SnapIndex, start: RoadStart): RoadTrack {
  const ix = index as Index;
  const r = ix.roads.indexOf(start.road);
  const [sx, sy] = ix.proj.toXY(start.at);
  const want = start.kind === 'road-line' ? SEG_LINE : SEG_ROAD;
  const segs: number[] = [];
  const ids: number[] = [];
  const seen = new Set<number>();
  const R = TRACK_REACH_M;
  const orient = orientedCentre(ix, r, sx, sy, R + ROAD_OWNER_REACH_M + ix.maxHalfWidth);
  const startSide = sideOf(ix, orient, sx, sy);
  visit(ix.segGrid, sx - R, sy - R, sx + R, sy + R, (k) => {
    if (seen.has(k)) return;
    seen.add(k);
    if (ix.segKind[k] !== want) return;
    const ax = ix.segs[k * 4];
    const ay = ix.segs[k * 4 + 1];
    const bx = ix.segs[k * 4 + 2];
    const by = ix.segs[k * 4 + 3];
    if (nearestOnSeg(ix.segs, k, sx, sy).d > R) return;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    if (want === SEG_LINE ? ix.segOwner[k] !== r : surfaceRoad(ix, mx, my) !== r) return;
    // The start's own segment is always on its own side.
    if (nearestOnSeg(ix.segs, k, sx, sy).d > 1e-6 && sideOf(ix, orient, mx, my) !== startSide) return;
    segs.push(ax, ay, bx, by);
    ids.push(k);
  });
  // Inward: away from the nearest point of the road's centreline.
  let cx = sx;
  let cy = sy;
  let cd = Infinity;
  const reach = ROAD_OWNER_REACH_M + ix.maxHalfWidth;
  visit(ix.centreGrid, sx - reach, sy - reach, sx + reach, sy + reach, (k) => {
    if (ix.centreOwner[k] !== r) return;
    const h = nearestOnSeg(ix.centre, k, sx, sy);
    if (h.d < cd) {
      cd = h.d;
      cx = h.x;
      cy = h.y;
    }
  });
  const len = Math.hypot(sx - cx, sy - cy);
  const inward = len > 1e-6 ? ix.proj.toLngLat([sx + (sx - cx) / len, sy + (sy - cy) / len]) : start.at;
  const track: Omit<Track, typeof trackBrand> = { start, inward, ix, sx, sy, segs: Float64Array.from(segs), ids: Int32Array.from(ids) };
  return track as Track;
}

export interface FrontageEnd {
  at: LngLat;
  /** The road line strays more than BEND_M from the straight frontage between the start and this point. */
  bend: boolean;
}

/** Where the frontage ends for a pointer at `raw`: the nearest point on the track (rule R3), and whether the road bends on the way (R4). */
export function followRoad(track: RoadTrack, raw: LngLat): FrontageEnd {
  const t = track as Track;
  const { ix, segs } = t;
  const [px, py] = ix.proj.toXY(raw);
  let best: { x: number; y: number; d: number } | null = null;
  for (let i = 0; i < segs.length / 4; i++) {
    const h = nearestOnSeg(segs, i, px, py);
    if (best && h.d >= best.d) continue;
    if (t.start.kind === 'road-line' && insideReserve(ix, t.ids[i], h.x, h.y)) continue;
    best = h;
  }
  if (!best) return { at: t.start.at, bend: false };
  // R4: how far the road line strays from the straight frontage between the two points.
  const ux = best.x - t.sx;
  const uy = best.y - t.sy;
  const L = Math.hypot(ux, uy);
  let bend = false;
  if (L > 1) {
    const vx = ux / L;
    const vy = uy / L;
    for (let i = 0; i < segs.length && !bend; i += 2) {
      const qx = segs[i] - t.sx;
      const qy = segs[i + 1] - t.sy;
      const along = qx * vx + qy * vy;
      if (along <= 0.5 || along >= L - 0.5) continue;
      if (Math.abs(qx * vy - qy * vx) > BEND_M) bend = true;
    }
  }
  return { at: ix.proj.toLngLat([best.x, best.y]), bend };
}

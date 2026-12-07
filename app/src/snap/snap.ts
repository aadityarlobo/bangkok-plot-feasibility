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
  return bestK < 0 ? null : ix.roads[ix.centreOwner[bestK]].name;
}

function withName(base: string, name: string | null): string {
  return name ? `${base}, ${name}` : base;
}

function edgeLabel(ix: Index, seg: number, x: number, y: number): string {
  const k = ix.segKind[seg];
  if (k === SEG_ROAD) return withName('Road edge', roadNameNear(ix, x, y));
  if (k === SEG_LINE) {
    const road = ix.roads[ix.segOwner[seg]];
    return `${withName('Legal road line', road.name)} (${road.width} m reserve)`;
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
  if (best < 0) return null;
  const outer = ix.bOuter[best];
  const keep = simplifyRing(outer, SIMPLIFY_M, SIMPLIFY_TURN_DEG);
  const kept = keep.length >= 3 ? keep : outer.map((_, i) => i);
  // Map back to the survey's own lon/lat values (the open ring in metres was built from the same vertices in order).
  const ll = ix.buildings[best].rings[0];
  const llOpen = openRingIndices(ll.map(ix.proj.toXY)).map((i) => ll[i]);
  return kept.map((i) => [llOpen[i][0], llOpen[i][1]] as LngLat);
}

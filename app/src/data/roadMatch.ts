// Matching plot edges to road centrelines (SPEC 3, "Edge type", auto rule):
// an edge is a road edge if its midpoint lies within 4 m + half the road's width of a road
// centreline and the edge runs within 30 degrees of that centreline.
//
// Width used for the reach: the legal width when the register has one; else the carriageway
// (surface) width; else 0, so a base-map centreline with no width reaches 4 m.
// The direction compared is that of the centreline segment nearest the edge midpoint.
// When several roads qualify, the one whose reserve edge is nearest wins (distance minus half
// width), so a register line beats a base-map line drawn along the same street.

import type { LngLat, RoadFeature } from '../types';
import { bboxCentre, lineAngle, makeProjection, pointSegmentDistance, type Projection, type XY } from './geo';

export const AUTO_MARGIN_M = 4;
export const AUTO_ANGLE_DEG = 30;

interface PreparedRoad {
  road: RoadFeature;
  /** Segments as [ax, ay, bx, by] in metres. */
  segs: Float64Array;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RoadIndex {
  projection: Projection;
  roads: PreparedRoad[];
}

export interface RoadMatch {
  road: RoadFeature;
  /** Distance from the edge midpoint to the centreline, metres. */
  distance: number;
  /** Angle between the edge and the nearest centreline segment, degrees, 0 to 90. */
  angle: number;
  /** distance minus half the reach width: how far the midpoint is from the road's edge. */
  gap: number;
}

/** Width that sets how far the auto rule reaches from a centreline. */
export function reachWidth(road: RoadFeature): number {
  return road.width ?? road.surface ?? 0;
}

/** Projects every road once, so matching on each drag frame is cheap. */
export function prepareRoads(roads: readonly RoadFeature[], origin?: LngLat): RoadIndex {
  const projection = makeProjection(origin ?? bboxCentre(roads.flatMap((r) => r.lines.flat())));
  const prepared = roads.map((road) => {
    const pts = road.lines.map((l) => l.map(projection.toXY));
    const count = pts.reduce((s, l) => s + l.length - 1, 0);
    const segs = new Float64Array(count * 4);
    let k = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const l of pts) {
      for (let i = 0; i < l.length; i++) {
        const [x, y] = l[i];
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        if (i > 0) {
          segs.set([l[i - 1][0], l[i - 1][1], x, y], k);
          k += 4;
        }
      }
    }
    return { road, segs, minX, minY, maxX, maxY };
  });
  return { projection, roads: prepared };
}

/** Nearest segment of one road to point p, within `limit` metres of its bounding box. */
function nearestOn(r: PreparedRoad, p: XY, dir: XY, limit: number): RoadMatch | null {
  if (p[0] < r.minX - limit || p[0] > r.maxX + limit || p[1] < r.minY - limit || p[1] > r.maxY + limit) return null;
  let best = Infinity;
  let bestK = -1;
  const s = r.segs;
  for (let k = 0; k < s.length; k += 4) {
    const d = pointSegmentDistance(p, [s[k], s[k + 1]], [s[k + 2], s[k + 3]]);
    if (d < best) {
      best = d;
      bestK = k;
    }
  }
  if (bestK < 0 || best > limit) return null;
  const angle = lineAngle(dir, [s[bestK + 2] - s[bestK], s[bestK + 3] - s[bestK + 1]]);
  return { road: r.road, distance: best, angle, gap: best - reachWidth(r.road) / 2 };
}

function edgeFrame(index: RoadIndex, a: LngLat, b: LngLat): { mid: XY; dir: XY } {
  const pa = index.projection.toXY(a);
  const pb = index.projection.toXY(b);
  return { mid: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2], dir: [pb[0] - pa[0], pb[1] - pa[1]] };
}

function better(m: RoadMatch, best: RoadMatch | null): boolean {
  if (!best) return true;
  if (m.gap !== best.gap) return m.gap < best.gap;
  return m.road.register && !best.road.register;
}

/** The auto rule: the road this edge faces, or null for a neighbour edge. */
export function autoMatch(index: RoadIndex, a: LngLat, b: LngLat): RoadMatch | null {
  const { mid, dir } = edgeFrame(index, a, b);
  let best: RoadMatch | null = null;
  for (const r of index.roads) {
    const reach = AUTO_MARGIN_M + reachWidth(r.road) / 2;
    const m = nearestOn(r, mid, dir, reach);
    if (m && m.angle <= AUTO_ANGLE_DEG && better(m, best)) best = m;
  }
  return best;
}

/**
 * The road an edge the user has called a road most likely faces: the nearest centreline within
 * `maxDistance` metres, preferring ones that run within 30 degrees of the edge.
 */
export function nearestRoad(index: RoadIndex, a: LngLat, b: LngLat, maxDistance = 60): RoadMatch | null {
  const { mid, dir } = edgeFrame(index, a, b);
  let parallel: RoadMatch | null = null;
  let any: RoadMatch | null = null;
  for (const r of index.roads) {
    const m = nearestOn(r, mid, dir, maxDistance);
    if (!m) continue;
    if (m.angle <= AUTO_ANGLE_DEG && (!parallel || m.distance < parallel.distance)) parallel = m;
    if (!any || m.distance < any.distance) any = m;
  }
  return parallel ?? any;
}

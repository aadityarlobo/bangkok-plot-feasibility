// The deed plot on the map: the road line near the pointer, and the plot's corners in longitude and latitude
// with its area held to the deed's as the Plot section shows it (one decimal), on the link grid.

import type { LngLat } from '../types';
import { lngLatArea, makeProjection, type Projection, type XY } from '../data/geo';
import { formatOneDp } from '../data/units';
import { roadTrack, snapToRoad, type SnapIndex } from '../snap/snap';
import { snapToLinkGrid } from '../state/plotEdits';
import { centroid, type RoadLine } from './geometry';

/**
 * The legal road line (or, for a road with no legal width, its surveyed edge) nearest `raw` within `reachM`,
 * in the projection's metres, with the unit vector from the road into the land. Null when none is in reach.
 */
export function roadLineNear(index: SnapIndex, proj: Projection, raw: LngLat, reachM: number): (RoadLine & { roadName: string | null }) | null {
  const start = snapToRoad(index, raw, reachM);
  if (!start) return null;
  const track = roadTrack(index, start);
  const at = proj.toXY(start.at);
  const inPt = proj.toXY(track.inward);
  const dx = inPt[0] - at[0];
  const dy = inPt[1] - at[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return { at, inward: [dx / len, dy / len], roadName: start.road.name ?? null };
}

/**
 * Corners on the map for a plot in metres about `proj`'s origin, scaled about their centroid until the area
 * of the corners as stored (on the link grid) shows as `areaSqm` does, or as near as three passes get.
 */
export function cornersOnMap(points: readonly XY[], proj: Projection, areaSqm: number): LngLat[] {
  const c = centroid(points);
  let k = 1;
  let out = points.map((p) => snapToLinkGrid(proj.toLngLat(p)));
  for (let i = 0; i < 3; i++) {
    const got = lngLatArea(out);
    if (formatOneDp(got) === formatOneDp(areaSqm) || !(got > 0)) break;
    k *= Math.sqrt(areaSqm / got);
    out = points.map(([x, y]) => snapToLinkGrid(proj.toLngLat([c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k])));
  }
  return out;
}

export function projectionAt(at: LngLat): Projection {
  return makeProjection(at);
}

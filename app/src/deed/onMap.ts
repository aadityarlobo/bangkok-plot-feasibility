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
  const want = formatOneDp(areaSqm);
  const at = (k: number) => points.map(([x, y]) => snapToLinkGrid(proj.toLngLat([c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k])));
  let k = 1;
  let out = at(k);
  for (let i = 0; i < 3; i++) {
    const got = lngLatArea(out);
    if (formatOneDp(got) === want || !(got > 0)) return out;
    k *= Math.sqrt(areaSqm / got);
    out = at(k);
  }
  if (formatOneDp(lngLatArea(out)) === want) return out;
  return nudgeToArea(out, want) ?? out;
}

const GRID = 1e-7;
const REACH = 4;

/**
 * The link grid (about 1 cm) moves a large plot's area in steps of about half a sq m, which can step over the
 * shown value. Moves one corner, or else two, by at most REACH grid steps each way so the area shows as
 * `want`, with the fewest steps. Null when nothing in reach does.
 */
function nudgeToArea(ring: LngLat[], want: string): LngLat[] | null {
  const steps: { dx: number; dy: number; cost: number }[] = [];
  for (let dx = -REACH; dx <= REACH; dx++) for (let dy = -REACH; dy <= REACH; dy++) if (dx || dy) steps.push({ dx, dy, cost: Math.abs(dx) + Math.abs(dy) });
  steps.sort((a, b) => a.cost - b.cost);
  const moved = (p: LngLat, s: { dx: number; dy: number }): LngLat => snapToLinkGrid([p[0] + s.dx * GRID, p[1] + s.dy * GRID]);
  for (const s of steps) {
    for (let i = 0; i < ring.length; i++) {
      const r = ring.slice();
      r[i] = moved(ring[i], s);
      if (formatOneDp(lngLatArea(r)) === want) return r;
    }
  }
  let best: { r: LngLat[]; cost: number } | null = null;
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 1; j < ring.length; j++) {
      for (const a of steps) {
        if (best && a.cost >= best.cost) break;
        for (const b of steps) {
          if (best && a.cost + b.cost >= best.cost) break;
          const r = ring.slice();
          r[i] = moved(ring[i], a);
          r[j] = moved(ring[j], b);
          if (formatOneDp(lngLatArea(r)) === want) best = { r, cost: a.cost + b.cost };
        }
      }
    }
  }
  return best ? best.r : null;
}

export function projectionAt(at: LngLat): Projection {
  return makeProjection(at);
}

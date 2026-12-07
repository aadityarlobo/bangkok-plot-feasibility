// Existing buildings and the plot. The rule for a building counted as on the plot, and so assumed
// cleared (ghosted on the map and named in the notes): the mean of its outline's corners lies inside the
// plot outline. A building that is not counted but still overlaps the plot by more than 5 sq m is listed
// separately (crossingBuildings): it is kept, drawn see-through, and named in a note.

import pc from 'polygon-clipping';
import type { BuildingFeature, LngLat, SiteData } from '../types';
import { bboxCentre, makeProjection, pointInRing, signedArea, type XY } from '../data/geo';

interface Centres {
  ids: Int32Array;
  xy: Float64Array;
}

const cache = new WeakMap<SiteData, Centres>();
const boxes = new WeakMap<SiteData, Float64Array>();

/** Overlap above this, sq m, counts a kept building as crossing the plot outline. */
export const CROSSING_MIN_AREA = 5;

export interface CrossingBuilding {
  id: number;
  /** Area of the building's footprint inside the plot outline, sq m. */
  overlap: number;
}

function centreOf(b: BuildingFeature): LngLat {
  const ring = b.rings[0];
  let x = 0;
  let y = 0;
  const n = ring.length > 1 ? ring.length - 1 : ring.length;
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / n, y / n];
}

function centres(site: SiteData): Centres {
  let c = cache.get(site);
  if (!c) {
    const ids = new Int32Array(site.buildings.length);
    const xy = new Float64Array(site.buildings.length * 2);
    site.buildings.forEach((b, i) => {
      const [x, y] = centreOf(b);
      ids[i] = b.id;
      xy[i * 2] = x;
      xy[i * 2 + 1] = y;
    });
    c = { ids, xy };
    cache.set(site, c);
  }
  return c;
}

export function buildingsOnPlot(site: SiteData, ring: readonly LngLat[]): number[] {
  if (ring.length < 3) return [];
  const { ids, xy } = centres(site);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const out = new Set<number>();
  for (let i = 0; i < ids.length; i++) {
    const x = xy[i * 2];
    const y = xy[i * 2 + 1];
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    if (pointInRing([x, y], ring)) out.add(ids[i]);
  }
  return [...out];
}

function bboxes(site: SiteData): Float64Array {
  let b = boxes.get(site);
  if (!b) {
    b = new Float64Array(site.buildings.length * 4);
    site.buildings.forEach((f, i) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [x, y] of f.rings[0] ?? []) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      b!.set([minX, minY, maxX, maxY], i * 4);
    });
    boxes.set(site, b);
  }
  return b;
}

const closed = (ring: readonly XY[]): [number, number][] => {
  const out = ring.map(([x, y]) => [x, y] as [number, number]);
  const a = out[0];
  const z = out[out.length - 1];
  if (a && z && (a[0] !== z[0] || a[1] !== z[1])) out.push([a[0], a[1]]);
  return out;
};

/**
 * Kept buildings (not in `cleared`) whose footprint overlaps the plot by more than 5 sq m, largest overlap
 * first. Scene data only: the engine never sees buildings, so no figure it returns changes.
 */
export function crossingBuildings(site: SiteData, ring: readonly LngLat[], cleared: readonly number[]): CrossingBuilding[] {
  if (ring.length < 3) return [];
  const skip = new Set(cleared);
  const box = bboxes(site);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const proj = makeProjection(bboxCentre([...ring]));
  const plot: [number, number][][] = [closed(ring.map(proj.toXY))];
  const out: CrossingBuilding[] = [];
  site.buildings.forEach((b, i) => {
    if (skip.has(b.id)) return;
    if (box[i * 4] > maxX || box[i * 4 + 2] < minX || box[i * 4 + 1] > maxY || box[i * 4 + 3] < minY) return;
    const rings = b.rings.filter((r) => r.length >= 3).map((r) => closed(r.map(proj.toXY)));
    if (!rings.length) return;
    let area = 0;
    try {
      for (const poly of pc.intersection(plot, rings)) {
        poly.forEach((r, k) => {
          const a = Math.abs(signedArea(r as XY[]));
          area += k === 0 ? a : -a;
        });
      }
    } catch {
      return;
    }
    if (area > CROSSING_MIN_AREA) out.push({ id: b.id, overlap: area });
  });
  return out.sort((p, q) => q.overlap - p.overlap);
}

// Ids of existing buildings standing on the plot (their footprint centre inside the outline).

import type { BuildingFeature, LngLat, SiteData } from '../types';
import { pointInRing } from '../data/geo';

interface Centres {
  ids: Int32Array;
  xy: Float64Array;
}

const cache = new WeakMap<SiteData, Centres>();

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

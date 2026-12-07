// Test fixtures: plots drawn in local metres around a point inside ย.10-4, and the real baked site data.

import type { EngineInput, EngineSite, LngLat, ResolvedEdge, StationFeature, ZoneFeature } from '../../types';
import { makeProjection } from '../project';

interface GeoFeature {
  geometry: { type: string; coordinates: number[][][] | number[][][][] | number[] };
  properties: Record<string, unknown>;
}

const raw = import.meta.glob<string>('../../../../data/baked/{zone,neighbours,stations}.json', { query: '?raw', import: 'default', eager: true });
const file = (name: string): string => {
  const key = Object.keys(raw).find((k) => k.endsWith(`${name}.json`));
  if (!key) throw new Error(`missing baked file ${name}`);
  return raw[key];
};

function zoneOf(f: GeoFeature): ZoneFeature {
  const g = f.geometry;
  const polygons = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as LngLat[][][];
  return { code: String(f.properties.code), far: Number(f.properties.far), osr: Number(f.properties.osr), polygons };
}

export const SITE: EngineSite = {
  zone: zoneOf(JSON.parse(file('zone')) as GeoFeature),
  neighbours: (JSON.parse(file('neighbours')) as { features: GeoFeature[] }).features.map(zoneOf),
  stations: (JSON.parse(file('stations')) as { features: GeoFeature[] }).features.map(
    (f): StationFeature => ({ name: String(f.properties.name), line: f.properties.line === null ? null : String(f.properties.line), at: f.geometry.coordinates as LngLat }),
  ),
};

export const SITE_NO_STATIONS: EngineSite = { ...SITE, stations: [] };

/** A point inside ย.10-4 near Sukhumvit Soi 39 (risk-checks.md test point). */
export const CENTRE: LngLat = [100.5745, 13.732];

/**
 * Convert local metres (x east, y north) to lon/lat with the engine's own projection at the corners' mean,
 * so the engine sees exactly this shape (the projection is affine).
 */
export function toLngLat(pts: [number, number][], centre: LngLat = CENTRE): LngLat[] {
  return pts.map(frame(pts, centre).toLngLat);
}

/** The mapping used by toLngLat for these corners, both ways, so tests can place and read points. */
export function frame(pts: [number, number][], centre: LngLat = CENTRE): { toLngLat: (p: [number, number]) => LngLat; toLocal: (p: LngLat) => [number, number] } {
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const proj = makeProjection(centre);
  return {
    toLngLat: (p) => proj.toLngLat([p[0] - mx, p[1] - my]),
    toLocal: (p) => {
      const q = proj.toLocal(p);
      return [q[0] + mx, q[1] + my];
    },
  };
}

export const road = (width: number | null, key = 'r1', name: string | null = 'Test road', plannedWidth: number | null = null): ResolvedEdge => ({
  kind: 'road',
  roadKey: key,
  roadName: name,
  width,
  widthSource: 'register',
  plannedWidth,
});
export const neighbour = (): ResolvedEdge => ({ kind: 'neighbour', roadKey: null, roadName: null, width: null, widthSource: null, plannedWidth: null });
export const water = (width: number | null): ResolvedEdge => ({ kind: 'waterway', roadKey: null, roadName: null, width, widthSource: 'user', plannedWidth: null });

export function makeInput(pts: [number, number][], edges: ResolvedEdge[], over: Partial<EngineInput> = {}, centre: LngLat = CENTRE): EngineInput {
  return {
    plot: toLngLat(pts, centre),
    edges,
    buildingType: 'condo',
    floorHeight: 3.2,
    roofAllowance: 1.2,
    bonusPct: 0,
    bonusRoute: 'none',
    sellableShare: 0.75,
    countParking: true,
    fireLanePlanted: false,
    avgUnit: 60,
    ...over,
  };
}

/** The worked example of regulations.md section 3: road frontage 32 m (bottom), rear 40 m, depth 44.4 m. */
export const TRAPEZOID: [number, number][] = [
  [-16, 0],
  [16, 0],
  [20, 44.4],
  [-20, 44.4],
];

export const workedExample = (over: Partial<EngineInput> = {}): EngineInput => makeInput(TRAPEZOID, [road(12, 'soi', 'Soi 39'), neighbour(), neighbour(), neighbour()], over);

export const rect = (w: number, d: number): [number, number][] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];

// Parsers from the baked GeoJSON files (data/baked/README.md) into the shared site types.
// Tolerant per feature: a feature with bad geometry is skipped and counted; a file that is not
// GeoJSON at all throws, so the loader can say which file failed.

import type { BuildingFeature, LngLat, RoadFeature, StationFeature, ZoneFeature } from '../types';

export class DataError extends Error {}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

function position(v: unknown): LngLat | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const x = num(v[0]);
  const y = num(v[1]);
  return x === null || y === null ? null : [x, y];
}

function line(v: unknown): LngLat[] | null {
  if (!Array.isArray(v)) return null;
  const out: LngLat[] = [];
  for (const p of v) {
    const q = position(p);
    if (!q) return null;
    out.push(q);
  }
  return out;
}

function polygon(v: unknown): LngLat[][] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const rings: LngLat[][] = [];
  for (const r of v) {
    const ring = line(r);
    if (!ring || ring.length < 4) return null;
    rings.push(ring);
  }
  return rings;
}

function polygonsOf(geometry: unknown): LngLat[][][] {
  if (!isRec(geometry)) return [];
  if (geometry.type === 'Polygon') {
    const p = polygon(geometry.coordinates);
    return p ? [p] : [];
  }
  if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.map(polygon).filter((p): p is LngLat[][] => p !== null);
  }
  return [];
}

function linesOf(geometry: unknown): LngLat[][] {
  if (!isRec(geometry)) return [];
  if (geometry.type === 'LineString') {
    const l = line(geometry.coordinates);
    return l && l.length >= 2 ? [l] : [];
  }
  if (geometry.type === 'MultiLineString' && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.map(line).filter((l): l is LngLat[] => l !== null && l.length >= 2);
  }
  return [];
}

interface RawFeature {
  geometry: unknown;
  props: Rec;
}

function featuresOf(json: unknown, file: string): RawFeature[] {
  if (isRec(json) && json.type === 'Feature') {
    return [{ geometry: json.geometry, props: isRec(json.properties) ? json.properties : {} }];
  }
  if (!isRec(json) || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    throw new DataError(`${file} is not GeoJSON.`);
  }
  return json.features.filter(isRec).map((f) => ({ geometry: f.geometry, props: isRec(f.properties) ? f.properties : {} }));
}

function zoneFrom(f: RawFeature): ZoneFeature | null {
  const polygons = polygonsOf(f.geometry);
  const code = str(f.props.code);
  if (!polygons.length || !code) return null;
  return { code, far: num(f.props.far) ?? 0, osr: num(f.props.osr) ?? 0, polygons };
}

export function parseZone(json: unknown): ZoneFeature {
  const zone = featuresOf(json, 'zone.json').map(zoneFrom).find((z) => z !== null);
  if (!zone) throw new DataError('zone.json has no zone polygon.');
  return zone;
}

export function parseNeighbours(json: unknown): ZoneFeature[] {
  return featuresOf(json, 'neighbours.json').map(zoneFrom).filter((z): z is ZoneFeature => z !== null);
}

const ROAD_LAYERS: readonly RoadFeature['layer'][] = ['main', 'district', 'other'];

export function parseRoads(json: unknown): RoadFeature[] {
  const out: RoadFeature[] = [];
  for (const f of featuresOf(json, 'roads.json')) {
    const lines = linesOf(f.geometry);
    const rawId = num(f.props.id) ?? str(f.props.id);
    if (!lines.length || rawId === null) continue;
    const layer = ROAD_LAYERS.find((l) => l === f.props.layer) ?? 'other';
    const register = f.props.register === true;
    // Object ids repeat across source layers, so the key carries the layer.
    out.push({
      id: `${register ? layer : 'basemap'}:${rawId}`,
      name: str(f.props.name),
      width: register ? num(f.props.width) : null,
      surface: num(f.props.surface),
      layer,
      register,
      lines,
    });
  }
  return out;
}

export function parseBuildings(json: unknown): BuildingFeature[] {
  const out: BuildingFeature[] = [];
  for (const f of featuresOf(json, 'buildings.json')) {
    const id = num(f.props.id);
    if (id === null) continue;
    const h = num(f.props.h);
    for (const rings of polygonsOf(f.geometry)) {
      out.push({ id, h: h !== null && h > 0 ? h : null, rings });
    }
  }
  return out;
}

export function parseStations(json: unknown): StationFeature[] {
  const out: StationFeature[] = [];
  for (const f of featuresOf(json, 'stations.json')) {
    const at = isRec(f.geometry) && f.geometry.type === 'Point' ? position(f.geometry.coordinates) : null;
    const name = str(f.props.name);
    if (!at || !name) continue;
    out.push({ name, line: str(f.props.line), at });
  }
  return out;
}

/** Road surface polygons, drawn as the ground-level roads. */
export function parseRoadAreas(json: unknown): LngLat[][][] {
  return featuresOf(json, 'road_areas.json').flatMap((f) => polygonsOf(f.geometry));
}

/** One source layer behind a baked file. */
export interface MetaSource {
  file: string;
  /** Map server address of the layer's service. */
  service: string;
  layer: number | null;
  count: number | null;
}

export interface SiteMeta {
  /** ISO time the BMA data was fetched. */
  fetchedAt: string | null;
  buildings: number | null;
  roads: number | null;
  stations: number | null;
  /** Per file and source layer, for the Sources panel. */
  sources: MetaSource[];
  credit: string | null;
  buildingsWithoutHeight: number | null;
  roadsRegister: number | null;
  roadsRegisterWithWidth: number | null;
  roadsBasemapOnly: number | null;
  roadAreas: number | null;
  neighbours: number | null;
  warnings: string[];
}

export function parseMeta(json: unknown): SiteMeta {
  if (!isRec(json)) throw new DataError('meta.json is not an object.');
  const counts = isRec(json.counts) ? json.counts : {};
  const b = isRec(counts.buildings) ? counts.buildings : {};
  const r = isRec(counts.roads) ? counts.roads : {};
  const sources: MetaSource[] = Array.isArray(json.sources)
    ? json.sources.flatMap((x): MetaSource[] => {
        if (!isRec(x)) return [];
        const file = str(x.file);
        const service = str(x.service);
        return file && service ? [{ file, service, layer: num(x.layer), count: num(x.count) }] : [];
      })
    : [];
  return {
    fetchedAt: str(json.fetched_at),
    buildings: num(b.total),
    roads: num(r.total),
    stations: num(counts.stations),
    sources,
    credit: str(json.credit),
    buildingsWithoutHeight: num(b.without_height),
    roadsRegister: num(r.register),
    roadsRegisterWithWidth: num(r.register_with_legal_width),
    roadsBasemapOnly: num(r.basemap_only),
    roadAreas: num(counts.road_areas),
    neighbours: num(counts.neighbours),
    warnings: Array.isArray(json.warnings) ? json.warnings.flatMap((w) => (typeof w === 'string' ? [w] : [])) : [],
  };
}

// GeoJSON for the map sources, built once per loaded site.

import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon } from 'geojson';
import type { SiteBundle } from '../data/load';
import { englishRoadName, stationLabel } from '../data/placeNames';
import { formatOneDp } from '../data/units';

/** Height drawn for a building whose height is unknown. */
export const UNKNOWN_HEIGHT_M = 6;

export interface SiteGeoJson {
  buildings: FeatureCollection<Polygon>;
  roadAreas: FeatureCollection<Polygon>;
  roads: FeatureCollection<MultiLineString>;
  zone: FeatureCollection<Polygon>;
  neighbours: FeatureCollection<Polygon>;
  stations: FeatureCollection<Point>;
}

function polygons(list: number[][][][]): FeatureCollection<Polygon> {
  return { type: 'FeatureCollection', features: list.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates } })) };
}

export function roadLabel(name: string | null, width: number | null): string {
  const shown = englishRoadName(name) ?? name ?? '';
  if (width === null) return shown;
  return shown ? `${shown}, ${formatOneDp(width)} m` : `${formatOneDp(width)} m`;
}

const cache = new WeakMap<SiteBundle, SiteGeoJson>();

export function siteGeoJson(bundle: SiteBundle): SiteGeoJson {
  const hit = cache.get(bundle);
  if (hit) return hit;
  const { site } = bundle;
  const out: SiteGeoJson = {
    buildings: {
      type: 'FeatureCollection',
      features: site.buildings.map((b) => ({
        type: 'Feature',
        properties: { id: b.id, known: b.h !== null, height: b.h ?? UNKNOWN_HEIGHT_M },
        geometry: { type: 'Polygon', coordinates: b.rings },
      })),
    },
    roadAreas: polygons(bundle.roadAreas),
    roads: {
      type: 'FeatureCollection',
      features: site.roads.map((r) => ({
        type: 'Feature',
        properties: { register: r.register, label: roadLabel(r.name, r.width) },
        geometry: { type: 'MultiLineString', coordinates: r.lines },
      })),
    },
    zone: polygons(site.zone.polygons),
    neighbours: polygons(site.neighbours.flatMap((z) => z.polygons)),
    stations: {
      type: 'FeatureCollection',
      features: site.stations.map((s) => ({ type: 'Feature', properties: { label: stationLabel(s.name) }, geometry: { type: 'Point', coordinates: s.at } })),
    },
  };
  cache.set(bundle, out);
  return out;
}

export function lineFeature(coordinates: number[][], properties: Record<string, string | number | boolean>): Feature<LineString> {
  return { type: 'Feature', properties, geometry: { type: 'LineString', coordinates } };
}

/** The road-name lines with each line passed through `keep` (used to clear names round the plot). */
export function roadLabelData(roads: FeatureCollection<MultiLineString>, keep: (lines: LngLatLine[]) => LngLatLine[]): FeatureCollection<MultiLineString> {
  return {
    type: 'FeatureCollection',
    features: roads.features.flatMap((f) => {
      const lines = keep(f.geometry.coordinates as LngLatLine[]);
      return lines.length ? [{ ...f, geometry: { type: 'MultiLineString' as const, coordinates: lines } }] : [];
    }),
  };
}

type LngLatLine = [number, number][];

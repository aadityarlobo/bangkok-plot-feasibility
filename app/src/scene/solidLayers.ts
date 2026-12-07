// Extruded solids for later slices: the allowed space and the designs, drawn as stacks of floor
// slices, each with a base and a height. One map source and layer per layer id.

import type { FeatureCollection, Polygon } from 'geojson';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '../types';
import type { ColourToken, Palette } from './colours';

export interface Solid {
  /** Outer ring then holes, lon/lat; rings need not be closed. */
  polygon: LngLat[][];
  /** Bottom of the slice above ground, metres. */
  base: number;
  /** Top of the slice above ground, metres. */
  height: number;
  /** Colour token, resolved for the current theme. */
  tone: ColourToken;
}

export interface SolidLayerOptions {
  /** 0 to 1; one value for the whole layer. Default 0.85. */
  opacity?: number;
}

export interface SolidSet {
  solids: readonly Solid[];
  options: SolidLayerOptions;
}

const close = (ring: LngLat[]): LngLat[] => {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...ring, a] : ring;
};

function data(solids: readonly Solid[], c: Palette): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: solids.map((s) => ({
      type: 'Feature',
      properties: { base: s.base, top: s.height, colour: c[s.tone] },
      geometry: { type: 'Polygon', coordinates: s.polygon.map(close) },
    })),
  };
}

export const solidLayerId = (id: string): string => `solids-${id}`;

/** Adds or replaces one solid layer, placed under the plot outline. */
export function putSolids(map: MlMap, id: string, set: SolidSet, c: Palette, beforeId: string | undefined): void {
  const layerId = solidLayerId(id);
  const source = map.getSource(layerId) as GeoJSONSource | undefined;
  if (source) {
    source.setData(data(set.solids, c));
    map.setPaintProperty(layerId, 'fill-extrusion-opacity', set.options.opacity ?? 0.85);
    return;
  }
  map.addSource(layerId, { type: 'geojson', data: data(set.solids, c) });
  map.addLayer(
    {
      id: layerId,
      type: 'fill-extrusion',
      source: layerId,
      paint: {
        'fill-extrusion-color': ['get', 'colour'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-opacity': set.options.opacity ?? 0.85,
      },
    },
    beforeId,
  );
}

export function dropSolids(map: MlMap, id: string): void {
  const layerId = solidLayerId(id);
  if (map.getLayer(layerId)) map.removeLayer(layerId);
  if (map.getSource(layerId)) map.removeSource(layerId);
}

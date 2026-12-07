// Extruded solids: the allowed space, the designs and their ground, drawn as stacks of slices, each with a
// base and a height. One map source and layer per layer id. A layer, once added, stays: new solids replace
// its data, an empty list empties it, so nothing is re-added on every change. Each solid carries a colour
// token; the layer's colour is one expression from tokens to colours, so a theme change only resets that
// expression.

import type { FeatureCollection, Polygon } from 'geojson';
import type { DataDrivenPropertyValueSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl';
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
  /** Shade the walls darker toward the ground (MapLibre's vertical gradient). Default true. */
  gradient?: boolean;
}

export interface SolidSet {
  solids: readonly Solid[];
  options: SolidLayerOptions;
}

const close = (ring: LngLat[]): LngLat[] => {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...ring, a] : ring;
};

/** Counts data updates; each feature carries the count of its update, so a check can tell when it is drawn. */
let generation = 0;

function data(solids: readonly Solid[], id = ''): FeatureCollection<Polygon> {
  const g = ++generation;
  if (import.meta.env.DEV || import.meta.env.VITE_SCENE_PROBE) {
    const w = window as unknown as { __solidsGen?: Record<string, number> };
    (w.__solidsGen ??= {})[id] = g;
  }
  return {
    type: 'FeatureCollection',
    features: solids.map((s) => ({
      type: 'Feature',
      properties: { base: s.base, top: s.height, tone: s.tone, g },
      geometry: { type: 'Polygon', coordinates: s.polygon.map(close) },
    })),
  };
}

/** The layer colour: each token used by the layer's solids, to its colour in the palette. */
export function toneColour(tones: Iterable<ColourToken>, c: Palette): DataDrivenPropertyValueSpecification<string> {
  const list = [...new Set(tones)];
  if (!list.length) return '#808080';
  if (list.length === 1) return c[list[0]];
  const pairs = list.flatMap((t) => [t, c[t]]);
  return ['match', ['get', 'tone'], ...pairs, '#808080'] as unknown as DataDrivenPropertyValueSpecification<string>;
}

export const solidLayerId = (id: string): string => `solids-${id}`;

/** Highest zoom the solids are cut into tiles at. */
export const SOLID_MAXZOOM = 17;

/** Fades between opacities when a view mode changes; instant when motion is reduced. */
export const OPACITY_FADE = 240;

/** Adds or updates one solid layer, placed before `beforeId`. Returns the tokens the layer uses. */
export function putSolids(map: MlMap, id: string, set: SolidSet, c: Palette, beforeId: string | undefined, fade: number): ColourToken[] {
  const layerId = solidLayerId(id);
  const tones = [...new Set(set.solids.map((s) => s.tone))];
  const source = map.getSource(layerId) as GeoJSONSource | undefined;
  const opacity = set.options.opacity ?? 0.85;
  if (source) {
    source.setData(data(set.solids, id));
    if (tones.length) map.setPaintProperty(layerId, 'fill-extrusion-color', toneColour(tones, c));
    if (map.getPaintProperty(layerId, 'fill-extrusion-opacity') !== opacity) map.setPaintProperty(layerId, 'fill-extrusion-opacity', opacity);
    return tones;
  }
  // Tolerance 0: the outlines are the engine's own and are drawn as given, never simplified. Tiles stop at
  // zoom 17 (closer views draw them enlarged): a change then re-cuts a quarter as many tiles, so new solids
  // appear sooner and all at once, at a drawing precision of about 2 cm.
  map.addSource(layerId, { type: 'geojson', data: data(set.solids, id), tolerance: 0, buffer: 8, maxzoom: SOLID_MAXZOOM });
  map.addLayer(
    {
      id: layerId,
      type: 'fill-extrusion',
      source: layerId,
      paint: {
        'fill-extrusion-color': toneColour(tones, c),
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-opacity': opacity,
        'fill-extrusion-opacity-transition': { duration: fade, delay: 0 },
        'fill-extrusion-vertical-gradient': set.options.gradient ?? true,
      },
    },
    beforeId,
  );
  return tones;
}

/** Recolours a layer for a palette (a step of a theme change). */
export function recolourSolids(map: MlMap, id: string, tones: readonly ColourToken[], c: Palette): void {
  const layerId = solidLayerId(id);
  if (tones.length && map.getLayer(layerId)) map.setPaintProperty(layerId, 'fill-extrusion-color', toneColour(tones, c));
}

/** Empties a layer, keeping it in place for the next solids. */
export function emptySolids(map: MlMap, id: string): void {
  (map.getSource(solidLayerId(id)) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] });
}

export function dropSolids(map: MlMap, id: string): void {
  const layerId = solidLayerId(id);
  if (map.getLayer(layerId)) map.removeLayer(layerId);
  if (map.getSource(layerId)) map.removeSource(layerId);
}

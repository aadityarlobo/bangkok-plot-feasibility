// The plot outline on the map: its ground fill, edges coloured by kind, and the outline being drawn.

import type { FeatureCollection, LineString, Polygon } from 'geojson';
import type { ExpressionSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '../types';
import type { Palette } from './colours';
import { lineFeature } from './geojson';

export const PLOT_LAYER = {
  fill: 'plot-fill',
  casing: 'plot-edges-casing',
  edges: 'plot-edges',
  hit: 'plot-edges-hit',
  draft: 'plot-draft',
} as const;

export interface PlotEdgeView {
  /** Start corner id. */
  id: string;
  from: LngLat;
  to: LngLat;
  kind: 'road' | 'neighbour' | 'waterway';
}

export interface PlotView {
  /** Closed outline, or empty. */
  ring: LngLat[];
  edges: PlotEdgeView[];
  /** Open outline being drawn, ending at the pointer when it is over the map. */
  draft: LngLat[];
  selectedEdge: string | null;
  /** The outline crosses itself. */
  invalid: boolean;
}

export const EMPTY_PLOT: PlotView = { ring: [], edges: [], draft: [], selectedEdge: null, invalid: false };

const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };

function fillData(v: PlotView): FeatureCollection<Polygon> {
  const ring = v.ring.length >= 3 ? v.ring : v.draft.length >= 3 ? v.draft : [];
  if (!ring.length) return { type: 'FeatureCollection', features: [] };
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { invalid: v.invalid }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }] };
}

function edgeData(v: PlotView): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: v.edges.map((e) => lineFeature([e.from, e.to], { id: e.id, kind: e.kind, selected: e.id === v.selectedEdge })),
  };
}

function draftData(v: PlotView): FeatureCollection<LineString> {
  return { type: 'FeatureCollection', features: v.draft.length >= 2 ? [lineFeature(v.draft, {})] : [] };
}

/** Ground fill: added before the buildings so they hide it where they stand in front. */
export function addPlotFill(map: MlMap, c: Palette, beforeId: string | undefined): void {
  map.addSource(PLOT_LAYER.fill, { type: 'geojson', data: empty });
  map.addLayer(
    { id: PLOT_LAYER.fill, type: 'fill', source: PLOT_LAYER.fill, paint: { 'fill-color': ['case', ['get', 'invalid'], c['--fail'], c['--ink']], 'fill-opacity': ['case', ['get', 'invalid'], 0.2, 0.07] } },
    beforeId,
  );
}

/** Edge lines: added after the 3D layers so the outline stays visible through buildings. */
export function addPlotLines(map: MlMap, c: Palette): void {
  map.addSource(PLOT_LAYER.edges, { type: 'geojson', data: empty });
  map.addSource(PLOT_LAYER.draft, { type: 'geojson', data: empty });
  const width: ExpressionSpecification = ['case', ['get', 'selected'], 7, ['match', ['get', 'kind'], 'road', 5, 'waterway', 4, 3]];
  map.addLayer({
    id: PLOT_LAYER.casing,
    type: 'line',
    source: PLOT_LAYER.edges,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c['--map-label-halo'], 'line-width': ['+', width, 4] },
  });
  map.addLayer({
    id: PLOT_LAYER.edges,
    type: 'line',
    source: PLOT_LAYER.edges,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['match', ['get', 'kind'], 'road', c['--map-road'], 'waterway', c['--edge-waterway'], c['--edge-neighbour']],
      'line-width': width,
    },
  });
  map.addLayer({ id: PLOT_LAYER.hit, type: 'line', source: PLOT_LAYER.edges, paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 24 } });
  map.addLayer({
    id: PLOT_LAYER.draft,
    type: 'line',
    source: PLOT_LAYER.draft,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c['--ink'], 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
  });
}

export function updatePlot(map: MlMap, v: PlotView): void {
  (map.getSource(PLOT_LAYER.fill) as GeoJSONSource | undefined)?.setData(fillData(v));
  (map.getSource(PLOT_LAYER.edges) as GeoJSONSource | undefined)?.setData(edgeData(v));
  (map.getSource(PLOT_LAYER.draft) as GeoJSONSource | undefined)?.setData(draftData(v));
}

/**
 * Recolours the plot outline for a palette: the colours set per feature (fill, edges by kind) and the
 * uniform ones separately, since a per-feature change makes MapLibre re-read the source.
 */
export function recolourPlot(map: MlMap, c: Palette, which: { uniform: boolean; perFeature: boolean }): void {
  if (!map.getLayer(PLOT_LAYER.edges)) return;
  if (which.perFeature) {
    map.setPaintProperty(PLOT_LAYER.fill, 'fill-color', ['case', ['get', 'invalid'], c['--fail'], c['--ink']]);
    map.setPaintProperty(PLOT_LAYER.edges, 'line-color', ['match', ['get', 'kind'], 'road', c['--map-road'], 'waterway', c['--edge-waterway'], c['--edge-neighbour']]);
  }
  if (which.uniform) {
    map.setPaintProperty(PLOT_LAYER.casing, 'line-color', c['--map-label-halo']);
    map.setPaintProperty(PLOT_LAYER.draft, 'line-color', c['--ink']);
  }
}

// The real site around the plot: road surfaces, zone outlines, buildings in 3D at their surveyed
// heights in one neutral grey (or flat footprints while drawing and in 2D), road names with legal widths,
// and rail stations.

import type { ExpressionSpecification, FillExtrusionLayerSpecification, Map as MlMap } from 'maplibre-gl';
import type { Palette } from './colours';
import type { SiteGeoJson } from './geojson';

export const LAYER = {
  roadAreas: 'site-road-areas',
  neighbours: 'site-neighbours',
  zone: 'site-zone',
  buildings: 'site-buildings',
  ghosts: 'site-buildings-ghost',
  crossing: 'site-buildings-crossing',
  crossingLine: 'site-buildings-crossing-line',
  flat: 'site-buildings-flat',
  flatLine: 'site-buildings-flat-line',
  roadLabels: 'site-road-labels',
  stations: 'site-stations',
  stationLabels: 'site-station-labels',
} as const;

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

/** Ground layers go under the plot fill; 3D layers under the plot outline; labels on top. */
export function addGroundLayers(map: MlMap, geo: SiteGeoJson, c: Palette, beforeId: string | undefined): void {
  map.addSource(LAYER.roadAreas, { type: 'geojson', data: geo.roadAreas, tolerance: 0.2 });
  map.addSource(LAYER.zone, { type: 'geojson', data: geo.zone });
  map.addSource(LAYER.neighbours, { type: 'geojson', data: geo.neighbours });
  map.addLayer({ id: LAYER.roadAreas, type: 'fill', source: LAYER.roadAreas, minzoom: 13, paint: { 'fill-color': c['--road-surface'] } }, beforeId);
  map.addLayer({ id: LAYER.neighbours, type: 'line', source: LAYER.neighbours, paint: { 'line-color': c['--zone-outline'], 'line-opacity': 0.35, 'line-width': 1 } }, beforeId);
  map.addLayer(
    { id: LAYER.zone, type: 'line', source: LAYER.zone, layout: { 'line-join': 'round' }, paint: { 'line-color': c['--zone-outline'], 'line-width': 2, 'line-dasharray': [3, 2] } },
    beforeId,
  );
}

export function addBuildingLayers(map: MlMap, geo: SiteGeoJson, c: Palette, beforeId: string | undefined): void {
  map.addSource(LAYER.buildings, { type: 'geojson', data: geo.buildings, tolerance: 0.25, buffer: 64 });
  const paint: FillExtrusionLayerSpecification['paint'] = {
    // Taller buildings take a slightly darker tone, so the skyline reads in depth without competing with the plot.
    'fill-extrusion-color': ['case', ['get', 'known'], ['interpolate', ['linear'], ['get', 'height'], 12, c['--context-building'], 90, c['--context-building-tall']], c['--context-building-unknown']],
    'fill-extrusion-height': ['get', 'height'],
    'fill-extrusion-base': 0,
    'fill-extrusion-vertical-gradient': true,
  };
  // Existing buildings on the plot are drawn as dashed footprints on the ground only (SPEC 15.I), under
  // everything in 3D, so they never read as part of a design.
  map.addLayer(
    { id: LAYER.ghosts, type: 'line', source: LAYER.buildings, minzoom: 13, filter: ['in', ['get', 'id'], ['literal', []]], paint: { 'line-color': c['--ghost-outline'], 'line-width': 1.5, 'line-dasharray': [2, 2] } },
    beforeId,
  );
  map.addLayer({ id: LAYER.buildings, type: 'fill-extrusion', source: LAYER.buildings, minzoom: 13, paint: { ...paint, 'fill-extrusion-opacity': 1 } }, beforeId);
  // Neighbouring buildings that cross the plot outline but are kept: see-through, footprint outlined, so the
  // design behind them shows.
  const none: ExpressionSpecification = ['in', ['get', 'id'], ['literal', []]];
  map.addLayer(
    { id: LAYER.crossingLine, type: 'line', source: LAYER.buildings, minzoom: 13, filter: none, paint: { 'line-color': c['--crossing-outline'], 'line-width': 1.5, 'line-opacity': 0.8 } },
    beforeId,
  );
  map.addLayer({ id: LAYER.crossing, type: 'fill-extrusion', source: LAYER.buildings, minzoom: 13, filter: none, paint: { ...paint, 'fill-extrusion-opacity': CROSSING_OPACITY } }, beforeId);
  // Flat footprints, for drawing a plot and the 2D view: shown in place of the 3D buildings.
  map.addLayer(
    { id: LAYER.flat, type: 'fill', source: LAYER.buildings, minzoom: 13, layout: { visibility: 'none' }, paint: { 'fill-color': c['--context-building'], 'fill-opacity': 0.75 } },
    beforeId,
  );
  map.addLayer(
    { id: LAYER.flatLine, type: 'line', source: LAYER.buildings, minzoom: 13, layout: { visibility: 'none' }, paint: { 'line-color': c['--context-building-tall'], 'line-width': 0.75 } },
    beforeId,
  );
}

/** Opacity of a kept building that crosses the plot outline. */
export const CROSSING_OPACITY = 0.25;

/** Flat footprints in place of the 3D buildings (drawing a plot, the 2D view), or back to 3D. */
export function setFlatBuildings(map: MlMap, flat: boolean): void {
  if (!map.getLayer(LAYER.buildings)) return;
  for (const id of [LAYER.buildings, LAYER.crossing]) map.setLayoutProperty(id, 'visibility', flat ? 'none' : 'visible');
  for (const id of [LAYER.flat, LAYER.flatLine]) map.setLayoutProperty(id, 'visibility', flat ? 'visible' : 'none');
}

export function addLabelLayers(map: MlMap, geo: SiteGeoJson, c: Palette): void {
  map.addSource(LAYER.roadLabels, { type: 'geojson', data: geo.roads });
  map.addSource(LAYER.stations, { type: 'geojson', data: geo.stations });
  const text = { 'text-color': c['--map-label'], 'text-halo-color': c['--map-label-halo'], 'text-halo-width': 1.6 };
  map.addLayer({
    id: LAYER.roadLabels,
    type: 'symbol',
    source: LAYER.roadLabels,
    minzoom: 15,
    filter: ['any', ['get', 'register'], ['>=', ['zoom'], 16.5]],
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'symbol-spacing': 320, 'text-max-angle': 30 },
    paint: text,
  });
  map.addLayer({
    id: LAYER.stations,
    type: 'circle',
    source: LAYER.stations,
    paint: { 'circle-radius': 6, 'circle-color': c['--station'], 'circle-stroke-color': c['--map-label-halo'], 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: LAYER.stationLabels,
    type: 'symbol',
    source: LAYER.stations,
    layout: { 'text-field': ['get', 'label'], 'text-font': FONT_BOLD, 'text-size': 13, 'text-offset': [0, 1.1], 'text-anchor': 'top' },
    paint: text,
  });
}

/**
 * Shows the given building ids as ghosts (cleared for the design) and hides them from the solid layer;
 * `crossing` ids (kept, but crossing the plot outline) are drawn see-through with their footprint outlined.
 */
export function setGhosts(map: MlMap, ids: readonly number[], crossing: readonly number[] = []): void {
  if (!map.getLayer(LAYER.buildings)) return;
  const list: ExpressionSpecification = ['literal', [...ids]];
  const across: ExpressionSpecification = ['literal', [...crossing]];
  const hidden: ExpressionSpecification = ['literal', [...ids, ...crossing]];
  map.setFilter(LAYER.buildings, ids.length || crossing.length ? ['!', ['in', ['get', 'id'], hidden]] : null);
  map.setFilter(LAYER.ghosts, ['in', ['get', 'id'], list]);
  map.setFilter(LAYER.crossing, ['in', ['get', 'id'], across]);
  map.setFilter(LAYER.crossingLine, ['in', ['get', 'id'], across]);
  // Flat, a crossing building keeps only its outline, so the plan under it shows.
  map.setFilter(LAYER.flat, ids.length || crossing.length ? ['!', ['in', ['get', 'id'], hidden]] : null);
  map.setFilter(LAYER.flatLine, ids.length || crossing.length ? ['!', ['in', ['get', 'id'], hidden]] : null);
}

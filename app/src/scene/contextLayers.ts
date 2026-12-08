// The real site around the plot: road surfaces, zone outlines, buildings in 3D at their surveyed
// heights in one neutral grey (or flat footprints while drawing and in 2D), road names with legal widths,
// and rail stations.

import type { ExpressionSpecification, FillExtrusionLayerSpecification, Map as MlMap } from 'maplibre-gl';
import type { Palette } from './colours';
import type { SiteGeoJson } from './geojson';
import { setPaint } from './basemap';
import { mixColour } from './colours';

export const LAYER = {
  roadAreas: 'site-road-areas',
  neighbours: 'site-neighbours',
  zone: 'site-zone',
  buildings: 'site-buildings',
  ghosts: 'site-buildings-ghost',
  crossing: 'site-buildings-crossing',
  crossingLine: 'site-buildings-crossing-line',
  front: 'site-buildings-front',
  frontLine: 'site-buildings-front-line',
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

/**
 * Taller buildings take a slightly darker tone, so the skyline reads in depth without competing with the
 * plot. The tone steps by height band, one layer per band, each in a single colour: a colour that varies
 * per building would make MapLibre re-read all 10,000 buildings whenever the theme changes.
 */
const BANDS: { id: string; filter: ExpressionSpecification; height: number | null }[] = [
  { id: LAYER.buildings, filter: ['all', ['get', 'known'], ['<', ['get', 'height'], 20]], height: 12 },
  { id: `${LAYER.buildings}-20`, filter: ['all', ['get', 'known'], ['>=', ['get', 'height'], 20], ['<', ['get', 'height'], 35]], height: 27 },
  { id: `${LAYER.buildings}-35`, filter: ['all', ['get', 'known'], ['>=', ['get', 'height'], 35], ['<', ['get', 'height'], 55]], height: 45 },
  { id: `${LAYER.buildings}-55`, filter: ['all', ['get', 'known'], ['>=', ['get', 'height'], 55], ['<', ['get', 'height'], 80]], height: 67 },
  { id: `${LAYER.buildings}-80`, filter: ['all', ['get', 'known'], ['>=', ['get', 'height'], 80]], height: 90 },
  { id: `${LAYER.buildings}-unknown`, filter: ['!', ['get', 'known']], height: null },
];

/** The 3D building layers, one per height band. */
export const BUILDING_LAYERS = BANDS.map((b) => b.id);

const bandColour = (c: Palette, h: number | null): string =>
  h === null ? c['--context-building-unknown'] : mixColour(c['--context-building'], c['--context-building-tall'], Math.min(1, Math.max(0, (h - 12) / 78)));

export function addBuildingLayers(map: MlMap, geo: SiteGeoJson, c: Palette, beforeId: string | undefined): void {
  // Ids promoted, so a building can be marked as standing in front of the plot by feature state.
  map.addSource(LAYER.buildings, { type: 'geojson', data: geo.buildings, tolerance: 0.25, buffer: 64, promoteId: 'id' });
  const paint: FillExtrusionLayerSpecification['paint'] = {
    'fill-extrusion-height': ['get', 'height'],
    'fill-extrusion-base': 0,
    'fill-extrusion-vertical-gradient': true,
  };
  // A building in front of the plot drops to its footprint here; the front layers draw it see-through.
  const solidPaint: FillExtrusionLayerSpecification['paint'] = {
    ...paint,
    'fill-extrusion-height': ['case', ['boolean', ['feature-state', 'front'], false], 0, ['get', 'height']],
  };
  // Existing buildings on the plot are drawn as dashed footprints on the ground only (SPEC 15.I), under
  // everything in 3D, so they never read as part of a design.
  map.addLayer(
    { id: LAYER.ghosts, type: 'line', source: LAYER.buildings, minzoom: 13, filter: ['in', ['get', 'id'], ['literal', []]], paint: { 'line-color': c['--ghost-outline'], 'line-width': 1.5, 'line-dasharray': [2, 2] } },
    beforeId,
  );
  for (const b of BANDS) {
    map.addLayer(
      {
        id: b.id,
        type: 'fill-extrusion',
        source: LAYER.buildings,
        minzoom: 13,
        filter: b.filter,
        paint: { ...solidPaint, 'fill-extrusion-color': bandColour(c, b.height), 'fill-extrusion-opacity': 1, 'fill-extrusion-opacity-transition': { duration: 300, delay: 0 } },
      },
      beforeId,
    );
  }
  // Neighbouring buildings that cross the plot outline but are kept: see-through, footprint outlined, so the
  // design behind them shows.
  const none: ExpressionSpecification = ['in', ['get', 'id'], ['literal', []]];
  map.addLayer(
    { id: LAYER.crossingLine, type: 'line', source: LAYER.buildings, minzoom: 13, filter: none, paint: { 'line-color': c['--crossing-outline'], 'line-width': 1.5, 'line-opacity': 0.8 } },
    beforeId,
  );
  map.addLayer(
    { id: LAYER.crossing, type: 'fill-extrusion', source: LAYER.buildings, minzoom: 13, filter: none, paint: { ...paint, 'fill-extrusion-color': c['--context-building'], 'fill-extrusion-opacity': CROSSING_OPACITY } },
    beforeId,
  );
  // Buildings standing between the camera and the plot: the same see-through look, from a small source of
  // their own (scene/frontBuildings.ts), so changing the set never rebuilds the 10,000-building tiles.
  map.addSource(LAYER.front, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.25, buffer: 64 });
  map.addLayer({ id: LAYER.frontLine, type: 'line', source: LAYER.front, minzoom: 13, paint: { 'line-color': c['--crossing-outline'], 'line-width': 1.5, 'line-opacity': 0.8 } }, beforeId);
  map.addLayer(
    { id: LAYER.front, type: 'fill-extrusion', source: LAYER.front, minzoom: 13, paint: { ...paint, 'fill-extrusion-color': c['--context-building'], 'fill-extrusion-opacity': CROSSING_OPACITY } },
    beforeId,
  );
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
  for (const id of [...BUILDING_LAYERS, LAYER.crossing, LAYER.front, LAYER.frontLine]) map.setLayoutProperty(id, 'visibility', flat ? 'none' : 'visible');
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
  for (const b of BANDS) map.setFilter(b.id, ids.length || crossing.length ? ['all', b.filter, ['!', ['in', ['get', 'id'], hidden]]] : b.filter);
  map.setFilter(LAYER.ghosts, ['in', ['get', 'id'], list]);
  map.setFilter(LAYER.crossing, ['in', ['get', 'id'], across]);
  map.setFilter(LAYER.crossingLine, ['in', ['get', 'id'], across]);
  // Flat, a crossing building keeps only its outline, so the plan under it shows.
  map.setFilter(LAYER.flat, ids.length || crossing.length ? ['!', ['in', ['get', 'id'], hidden]] : null);
  map.setFilter(LAYER.flatLine, ids.length || crossing.length ? ['!', ['in', ['get', 'id'], hidden]] : null);
}

/** Every colour of the site layers for a palette: layer, paint property, value. */
function contextColours(c: Palette): [string, string, unknown][] {
  const text = (id: string): [string, string, unknown][] => [
    [id, 'text-color', c['--map-label']],
    [id, 'text-halo-color', c['--map-label-halo']],
  ];
  return [
    [LAYER.roadAreas, 'fill-color', c['--road-surface']],
    [LAYER.neighbours, 'line-color', c['--zone-outline']],
    [LAYER.zone, 'line-color', c['--zone-outline']],
    [LAYER.ghosts, 'line-color', c['--ghost-outline']],
    ...BANDS.map((b): [string, string, unknown] => [b.id, 'fill-extrusion-color', bandColour(c, b.height)]),
    [LAYER.crossingLine, 'line-color', c['--crossing-outline']],
    [LAYER.crossing, 'fill-extrusion-color', c['--context-building']],
    [LAYER.frontLine, 'line-color', c['--crossing-outline']],
    [LAYER.front, 'fill-extrusion-color', c['--context-building']],
    [LAYER.flat, 'fill-color', c['--context-building']],
    [LAYER.flatLine, 'line-color', c['--context-building-tall']],
    ...text(LAYER.roadLabels),
    [LAYER.stations, 'circle-color', c['--station']],
    [LAYER.stations, 'circle-stroke-color', c['--map-label-halo']],
    ...text(LAYER.stationLabels),
  ];
}

/** Recolours the site layers for a palette (every colour here is one per layer, so this is cheap). */
export function recolourContext(map: MlMap, c: Palette): void {
  if (!map.getLayer(LAYER.buildings)) return;
  for (const [id, prop, value] of contextColours(c)) setPaint(map, id, prop, value);
}

/** Fades the 3D buildings, so a rule's effect stands out. */
export function setBuildingsOpacity(map: MlMap, opacity: number): void {
  for (const id of BUILDING_LAYERS) if (map.getLayer(id)) map.setPaintProperty(id, 'fill-extrusion-opacity', opacity);
  if (map.getLayer(LAYER.front)) map.setPaintProperty(LAYER.front, 'fill-extrusion-opacity', Math.min(CROSSING_OPACITY, opacity));
}

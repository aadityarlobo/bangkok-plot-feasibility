// Owns the MapLibre map. This is the public drawing API for later slices:
//   setSolids(layerId, solids, options)  stacks of floor slices (allowed space, designs)
//   clearSolids(layerId)
//   fitTo(points), resetView(), setPlot(view), setGhosts(ids)
// Everything drawn is kept here and re-added when the theme swaps the basemap style.

import { LngLatBounds, Map as MlMap, setWorkerUrl, type LayerSpecification, type StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LngLat } from '../types';
import type { SiteBundle } from '../data/load';
import type { Dimension } from '../state/store';
import type { Theme } from '../state/theme';
import { readPalette } from './colours';
import { addBuildingLayers, addGroundLayers, addLabelLayers, LAYER, setGhosts } from './contextLayers';
import { bearingFromRoad, linesOutsideCircle } from './geometry';
import { makeProjection } from '../data/geo';
import { roadLabelData, siteGeoJson } from './geojson';
import { Overlay3D, OVERLAY_LAYER, type OverlayPart } from './overlay3d';
import { addPlotFill, addPlotLines, EMPTY_PLOT, PLOT_LAYER, updatePlot, type PlotView } from './plotLayers';
import { dropSolids, putSolids, solidLayerId, type Solid, type SolidLayerOptions, type SolidSet } from './solidLayers';

// MapLibre 6 loads its worker from a separate file; Vite bundles it and gives its address.
setWorkerUrl(workerUrl);

const STYLES: Record<Theme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/** Basemap layers that would duplicate the site data: its buildings and its road names. */
const HIDDEN_SOURCE_LAYERS = new Set(['building', 'transportation_name']);
/** Basemap place and water names stop at street level, where they would sit on the result. */
const BASEMAP_LABEL_MAXZOOM = 15.5;

export const PITCH_3D = 55;
const BEARING = -18;

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class MapController {
  readonly map: MlMap;
  private theme: Theme;
  private dimension: Dimension = '3d';
  private bundle: SiteBundle | null = null;
  private plot: PlotView = EMPTY_PLOT;
  private ghosts: number[] = [];
  private readonly solids = new Map<string, SolidSet>();
  private padding: Padding = { top: 0, right: 0, bottom: 0, left: 0 };
  private installed = false;
  private contextAdded = false;
  /** Solid layer ids in draw order, bottom first; set by the results scene. */
  private order: string[] = [];
  private readonly overlay: Overlay3D;
  private contextOpacity = 1;
  private clearance: { centre: LngLat; radius: number } | null = null;

  constructor(container: HTMLElement, theme: Theme) {
    this.theme = theme;
    this.map = new MlMap({
      container,
      center: [100.5715, 13.7365],
      zoom: 14.6,
      pitch: PITCH_3D,
      bearing: BEARING,
      maxPitch: 70,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
      fadeDuration: reducedMotion() ? 0 : 200,
    });
    this.overlay = new Overlay3D(container);
    this.map.on('style.load', () => this.install());
    // The dark base map names a "wood-pattern" fill its sprite does not carry. Supply an empty (transparent)
    // image for any such name, so the layer draws nothing, as before, without a console warning.
    this.map.setMissingStyleImageResolver((id) => {
      if (!this.map.hasImage(id)) this.map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    this.loadStyle();
  }

  destroy(): void {
    this.overlay.destroy();
    this.map.remove();
  }

  /** The order solid layers are drawn in, bottom first. Layers not listed go on top. */
  setSolidOrder(ids: readonly string[]): void {
    this.order = [...ids];
  }

  /** Lines, planes and labels drawn by the overlay layer, by part. */
  setOverlay(key: string, part: OverlayPart | null): void {
    this.overlay.set(key, part);
  }

  /** Fades the surrounding buildings, so a rule's effect stands out. */
  setContextOpacity(opacity: number): void {
    if (opacity === this.contextOpacity) return;
    this.contextOpacity = opacity;
    if (this.map.getLayer(LAYER.buildings)) this.map.setPaintProperty(LAYER.buildings, 'fill-extrusion-opacity', opacity);
  }

  /** Keeps road and station names out of a circle round the plot, where they would paint over the result. */
  setLabelClearance(c: { centre: LngLat; radius: number } | null): void {
    const same = c && this.clearance && c.centre[0] === this.clearance.centre[0] && c.centre[1] === this.clearance.centre[1] && c.radius === this.clearance.radius;
    if (same || (!c && !this.clearance)) return;
    this.clearance = c;
    this.applyClearance();
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.loadStyle();
  }

  setSite(bundle: SiteBundle): void {
    if (this.bundle === bundle) return;
    const first = this.bundle === null;
    this.bundle = bundle;
    // Open on the whole zone, unless a plot (from a link) is already there to look at.
    if (first && !this.plot.ring.length) this.resetView(true);
    if (this.installed && !this.contextAdded) this.addContext();
  }

  setPlot(view: PlotView): void {
    this.plot = view;
    if (this.installed) updatePlot(this.map, view);
  }

  /** Building ids drawn as ghosts (existing buildings on the plot). */
  setGhosts(ids: number[]): void {
    this.ghosts = ids;
    if (this.contextAdded) setGhosts(this.map, ids);
  }

  /** Draws extruded solids under one layer id, replacing what that id drew before. */
  setSolids(layerId: string, solids: readonly Solid[], options: SolidLayerOptions = {}): void {
    const set = { solids, options };
    this.solids.set(layerId, set);
    if (this.installed) putSolids(this.map, layerId, set, readPalette(), this.beforeFor(layerId));
  }

  /** The layer a solid layer goes under: the next one in draw order that exists, else the overlay. */
  private beforeFor(layerId: string): string | undefined {
    const i = this.order.indexOf(layerId);
    if (i >= 0) {
      for (const next of this.order.slice(i + 1)) if (this.map.getLayer(solidLayerId(next))) return solidLayerId(next);
    }
    return this.map.getLayer(OVERLAY_LAYER) ? OVERLAY_LAYER : PLOT_LAYER.casing;
  }

  /**
   * Sets several solid layers at once. A layer whose solids array and opacity are the same objects as last
   * time is left alone, so its map source is not rebuilt; an empty list clears the layer.
   */
  setSolidsBatch(layers: Readonly<Record<string, { solids: readonly Solid[]; opacity: number }>>): void {
    for (const [id, next] of Object.entries(layers)) {
      const prev = this.solids.get(id);
      if (!next.solids.length) {
        if (prev) this.clearSolids(id);
        continue;
      }
      if (prev && prev.solids === next.solids && prev.options.opacity === next.opacity) continue;
      this.setSolids(id, next.solids, { opacity: next.opacity });
    }
  }

  clearSolids(layerId: string): void {
    this.solids.delete(layerId);
    if (this.installed) dropSolids(this.map, layerId);
  }

  /** Space kept clear by the panels floating over the map, in pixels. */
  setPadding(p: Padding): void {
    this.padding = p;
    this.overlay.setClear(p);
  }

  setDimension(d: Dimension): void {
    if (d === this.dimension) return;
    this.dimension = d;
    const duration = reducedMotion() ? 0 : 500;
    if (d === '2d') {
      this.map.easeTo({ pitch: 0, duration });
      this.map.once('moveend', () => {
        if (this.dimension === '2d') this.map.setMaxPitch(0);
      });
      this.map.touchPitch.disable();
    } else {
      this.map.setMaxPitch(70);
      this.map.touchPitch.enable();
      this.map.easeTo({ pitch: PITCH_3D, duration });
    }
  }

  /** Fits the camera to some points once, keeping clear of the panels. */
  fitTo(points: readonly LngLat[], bearing = this.map.getBearing(), instant = false): void {
    if (!points.length) return;
    const bounds = new LngLatBounds(points[0], points[0]);
    for (const p of points) bounds.extend(p);
    const m = 48;
    const p = this.padding;
    const canvas = this.map.getCanvas();
    // Keep the padding inside the canvas, or MapLibre refuses to fit.
    const room = (a: number, b: number, size: number) => (a + b + 2 * m < size - 40 ? [a + m, b + m] : [m / 2, m / 2]);
    const [left, right] = room(p.left, p.right, canvas.clientWidth);
    // In 3D, keep the upper part of the view free for the allowed space rising above the plot.
    const rise = this.dimension === '3d' ? Math.round(canvas.clientHeight * 0.22) : 0;
    const [top, bottom] = room(p.top + rise, p.bottom, canvas.clientHeight);
    this.map.fitBounds(bounds, {
      padding: { top, bottom, left, right },
      maxZoom: this.dimension === '3d' ? 18 : 18.6,
      pitch: this.dimension === '3d' ? PITCH_3D : 0,
      bearing,
      duration: instant || reducedMotion() ? 0 : 900,
    });
  }

  /** Back to the plot (or the whole zone) from the default angle. */
  resetView(instant = false): void {
    const target = this.plot.ring.length ? this.plot.ring : (this.bundle?.site.zone.polygons.flatMap((p) => p[0]) ?? []);
    const roads = this.plot.edges.flatMap((e, i) => (e.kind === 'road' ? [i] : []));
    this.fitTo(target, (this.plot.ring.length ? bearingFromRoad(this.plot.ring, roads) : null) ?? BEARING, instant);
  }

  /** Flies to street level over a point, keeping the pitch and bearing. */
  flyToStreet(at: LngLat, zoom: number): void {
    this.map.easeTo({ center: at, zoom, duration: reducedMotion() ? 0 : 700 });
  }

  zoomBy(delta: number): void {
    this.map.easeTo({ zoom: this.map.getZoom() + delta, duration: reducedMotion() ? 0 : 250 });
  }

  resetNorth(): void {
    this.map.easeTo({ bearing: 0, duration: reducedMotion() ? 0 : 300 });
  }

  private loadStyle(): void {
    this.installed = false;
    this.contextAdded = false;
    this.map.setStyle(STYLES[this.theme], { diff: false, transformStyle: (_prev, next) => trimBasemap(next) });
  }

  private install(): void {
    const c = readPalette();
    // A soft light from the upper left of the screen, so the faces of the 3D buildings and the allowed space
    // take different shades and read as volumes.
    this.map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: this.theme === 'dark' ? 0.28 : 0.42, position: [1.4, 210, 38] });
    const firstSymbol = this.map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    addPlotFill(this.map, c, firstSymbol);
    addPlotLines(this.map, c);
    this.map.addLayer(this.overlay, PLOT_LAYER.casing);
    this.installed = true;
    if (this.bundle) this.addContext();
    const ids = [...this.order.filter((id) => this.solids.has(id)), ...[...this.solids.keys()].filter((id) => !this.order.includes(id))];
    for (const id of ids) {
      const set = this.solids.get(id);
      if (set) putSolids(this.map, id, set, c, OVERLAY_LAYER);
    }
    updatePlot(this.map, this.plot);
  }

  private addContext(): void {
    if (!this.bundle) return;
    const c = readPalette();
    const geo = siteGeoJson(this.bundle);
    addGroundLayers(this.map, geo, c, PLOT_LAYER.fill);
    addBuildingLayers(this.map, geo, c, PLOT_LAYER.casing);
    addLabelLayers(this.map, geo, c);
    this.contextAdded = true;
    setGhosts(this.map, this.ghosts);
    if (this.contextOpacity !== 1) this.map.setPaintProperty(LAYER.buildings, 'fill-extrusion-opacity', this.contextOpacity);
    this.applyClearance();
  }

  private applyClearance(): void {
    if (!this.contextAdded || !this.bundle) return;
    const geo = siteGeoJson(this.bundle);
    const c = this.clearance;
    const source = this.map.getSource(LAYER.roadLabels) as import('maplibre-gl').GeoJSONSource | undefined;
    source?.setData(c ? roadLabelData(geo.roads, (lines) => linesOutsideCircle(lines, c.centre, c.radius)) : geo.roads);
    const near = c ? makeProjection(c.centre) : null;
    const stations = near && c ? { ...geo.stations, features: geo.stations.features.filter((f) => Math.hypot(...near.toXY(f.geometry.coordinates as LngLat)) > c.radius) } : geo.stations;
    (this.map.getSource(LAYER.stations) as import('maplibre-gl').GeoJSONSource | undefined)?.setData(stations);
  }
}

/** Hides the basemap's buildings and road names, and sets its ground to the theme's colour. */
function trimBasemap(next: StyleSpecification): StyleSpecification {
  const ground = readPalette()['--map-ground'];
  const layers = next.layers.map((l): LayerSpecification => {
    if (l.type === 'background') return { ...l, paint: { ...l.paint, 'background-color': ground } };
    if ('source-layer' in l && l['source-layer'] && HIDDEN_SOURCE_LAYERS.has(l['source-layer'])) {
      return { ...l, layout: { ...l.layout, visibility: 'none' } } as LayerSpecification;
    }
    if (l.type === 'symbol') return { ...l, maxzoom: Math.min(l.maxzoom ?? 24, BASEMAP_LABEL_MAXZOOM) };
    return l;
  });
  return { ...next, layers };
}

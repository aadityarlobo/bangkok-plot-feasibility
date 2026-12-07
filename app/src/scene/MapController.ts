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
import { addBuildingLayers, addGroundLayers, addLabelLayers, LAYER, setFlatBuildings, setGhosts } from './contextLayers';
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
/** Tilt range for orbiting the plot, degrees. */
export const ORBIT_PITCH = { min: 20, max: 70 } as const;
/** Degrees of turn per pixel dragged across, and of tilt per pixel dragged up or down. */
const TURN_PER_PX = 0.4;
const TILT_PER_PX = 0.25;
/** A drag shorter than this, in pixels, is still a click. */
const CLICK_TOLERANCE = 3;
/** One press of the Turn buttons, and of the left and right keys; one press of the up and down keys. */
export const TURN_STEP = 45;
const KEY_TURN = 15;
const KEY_TILT = 10;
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
  private crossing: number[] = [];
  /** True from Draw plot or Redraw until Finish or Cancel: camera straight down, flat buildings. */
  private drawMode = false;
  /** Camera tilt and turn from before drawing, put back on Cancel. */
  private beforeDraw: { pitch: number; bearing: number } | null = null;
  /** Centre of the plot: what a plain drag turns the view around, in 3D once a plot exists. */
  private orbitTarget: LngLat | null = null;
  private orbitDrag: { x: number; y: number; startX: number; startY: number; mode: 'orbit' | 'pan'; moved: boolean; touch: boolean } | null = null;
  private readonly orbitOff: (() => void)[] = [];
  /** Called once per drag that turns the view (for the first-use hint). */
  onOrbit: (() => void) | null = null;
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
    this.installOrbit();
  }

  destroy(): void {
    for (const off of this.orbitOff) off();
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

  /** Building ids drawn as ghosts (existing buildings on the plot), and kept ones crossing its outline. */
  setGhosts(ids: number[], crossing: number[] = []): void {
    this.ghosts = ids;
    this.crossing = crossing;
    if (this.contextAdded) setGhosts(this.map, ids, crossing);
  }

  /** The point a plain drag turns the view around (the plot's centre), or null with no plot. */
  setOrbitTarget(at: LngLat | null): void {
    this.orbitTarget = at;
  }

  /** True when a plain drag orbits the plot: a plot exists, the view is 3D and no plot is being drawn. */
  get orbiting(): boolean {
    return this.orbitTarget !== null && this.dimension === '3d' && !this.drawMode;
  }

  /** Turns the view by `deg` around the plot (or the view centre), easing unless motion is reduced. */
  turnBy(deg: number): void {
    const around = this.orbitTarget ?? undefined;
    this.map.easeTo({ bearing: this.map.getBearing() + deg, around: around ? { lng: around[0], lat: around[1] } : undefined, duration: reducedMotion() ? 0 : 350 });
  }

  /** Tilts the view by `deg` within the orbit range. */
  tiltBy(deg: number): void {
    const pitch = Math.min(ORBIT_PITCH.max, Math.max(ORBIT_PITCH.min, this.map.getPitch() + deg));
    this.map.easeTo({ pitch, duration: reducedMotion() ? 0 : 200 });
  }

  /** Turns and tilts at once, keeping the plot's centre on the same spot of the screen. */
  private orbitBy(dBearing: number, dPitch: number): void {
    const t = this.orbitTarget;
    const before = t ? this.map.project(t) : null;
    const pitch = Math.min(ORBIT_PITCH.max, Math.max(ORBIT_PITCH.min, this.map.getPitch() + dPitch));
    this.map.jumpTo({ bearing: this.map.getBearing() + dBearing, pitch });
    if (t && before) {
      const after = this.map.project(t);
      this.map.panBy([after.x - before.x, after.y - before.y], { duration: 0 });
    }
  }

  /**
   * In 3D with a plot: a plain drag (one finger on touch) orbits the plot; right-drag and Shift-drag pan.
   * Two fingers stay with the map: pan, pinch and twist. The plot's corner and edge handles sit outside
   * the canvas and stop their own events, so dragging them never orbits.
   */
  private installOrbit(): void {
    const canvas = this.map.getCanvas();
    const container = this.map.getCanvasContainer();
    const move = (x: number, y: number) => {
      const d = this.orbitDrag;
      if (!d) return;
      if (!d.moved && Math.hypot(x - d.startX, y - d.startY) < CLICK_TOLERANCE) return;
      const dx = x - d.x;
      const dy = y - d.y;
      d.x = x;
      d.y = y;
      if (!d.moved && d.mode === 'orbit') this.onOrbit?.();
      d.moved = true;
      if (d.mode === 'orbit') this.orbitBy(dx * TURN_PER_PX, -dy * TILT_PER_PX);
      else this.map.panBy([-dx, -dy], { duration: 0 });
    };
    const onMouseMove = (e: MouseEvent) => move(e.clientX, e.clientY);
    const swallowClick = (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const onMouseUp = () => {
      const d = this.orbitDrag;
      this.orbitDrag = null;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      // The map never saw the press, so it would call any release a click: after a drag, drop that click.
      if (d?.moved) {
        canvas.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => canvas.removeEventListener('click', swallowClick, { capture: true }), 0);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!this.orbiting) return;
      const pan = e.button === 2 || (e.button === 0 && e.shiftKey);
      if (e.button !== 0 && !pan) return;
      e.stopPropagation();
      e.preventDefault();
      this.map.stop();
      this.orbitDrag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, mode: pan ? 'pan' : 'orbit', moved: false, touch: false };
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      // Focus the map, so the arrow keys turn it next.
      container.focus({ preventScroll: true });
    };
    const onContextMenu = (e: MouseEvent) => {
      if (this.orbiting) e.preventDefault();
    };
    const onTouchStart = (e: TouchEvent) => {
      if (!this.orbiting) return;
      if (e.touches.length !== 1) {
        // A second finger: the map takes over (pan, pinch, twist).
        this.orbitDrag = null;
        return;
      }
      e.stopPropagation();
      const t = e.touches[0];
      this.map.stop();
      this.orbitDrag = { x: t.clientX, y: t.clientY, startX: t.clientX, startY: t.clientY, mode: 'orbit', moved: false, touch: true };
    };
    const onTouchMove = (e: TouchEvent) => {
      const d = this.orbitDrag;
      if (!d || !d.touch || e.touches.length !== 1) return;
      e.stopPropagation();
      e.preventDefault();
      move(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (this.orbitDrag?.touch && e.touches.length === 0) {
        if (this.orbitDrag.moved) e.stopPropagation();
        this.orbitDrag = null;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!this.orbiting || e.altKey || e.ctrlKey || e.metaKey) return;
      const turn = e.key === 'ArrowLeft' ? -KEY_TURN : e.key === 'ArrowRight' ? KEY_TURN : 0;
      const tilt = e.key === 'ArrowUp' ? KEY_TILT : e.key === 'ArrowDown' ? -KEY_TILT : 0;
      if (!turn && !tilt) return;
      e.preventDefault();
      e.stopPropagation();
      if (turn) this.turnBy(turn);
      else this.tiltBy(tilt);
    };
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);
    container.addEventListener('keydown', onKey, { capture: true });
    this.orbitOff.push(() => {
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      container.removeEventListener('keydown', onKey, { capture: true });
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    });
  }

  /** Buildings lie flat while drawing a plot and in the 2D view, so footprints line up with the outline. */
  private get flat(): boolean {
    return this.drawMode || this.dimension === '2d';
  }

  private applyFlat(): void {
    if (this.contextAdded) setFlatBuildings(this.map, this.flat);
  }

  /**
   * Drawing a plot: the camera looks straight down and the buildings lie flat, so a click lands where the
   * eye expects. `streetAt` also flies in to street level. On leaving, `restore` puts back the tilt and turn
   * from before (Cancel); a finished plot is framed by fitTo instead.
   */
  setDrawMode(on: boolean, opts: { streetAt?: LngLat; zoom?: number; restore?: boolean } = {}): void {
    if (on === this.drawMode) return;
    this.drawMode = on;
    const duration = reducedMotion() ? 0 : 500;
    if (on) {
      this.beforeDraw = { pitch: this.map.getPitch(), bearing: this.map.getBearing() };
      this.map.touchPitch.disable();
      this.map.easeTo({ pitch: 0, ...(opts.streetAt ? { center: opts.streetAt, zoom: opts.zoom } : {}), duration: reducedMotion() ? 0 : 700 });
      this.map.once('moveend', () => {
        if (this.drawMode) this.map.setMaxPitch(0);
      });
    } else {
      this.map.setMaxPitch(this.dimension === '2d' ? 0 : 70);
      if (this.dimension === '3d') this.map.touchPitch.enable();
      const back = this.beforeDraw;
      this.beforeDraw = null;
      if (opts.restore && back) this.map.easeTo({ pitch: this.dimension === '2d' ? 0 : back.pitch, bearing: back.bearing, duration });
    }
    this.applyFlat();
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
    this.applyFlat();
    const duration = reducedMotion() ? 0 : 500;
    if (this.drawMode) return;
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
      pitch: this.dimension === '3d' && !this.drawMode ? PITCH_3D : 0,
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
    setGhosts(this.map, this.ghosts, this.crossing);
    setFlatBuildings(this.map, this.flat);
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

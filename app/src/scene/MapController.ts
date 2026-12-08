// Owns the MapLibre map. This is the public drawing API for later slices:
//   setSolids(layerId, solids, options)  stacks of floor slices (allowed space, designs)
//   clearSolids(layerId)
//   fitTo(points), resetView(), setPlot(view), setGhosts(ids)
// The style is loaded once with both themes' base maps in it; a theme change recolours in place.

import { Map as MlMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LngLat } from '../types';
import type { SiteBundle } from '../data/load';
import type { Dimension } from '../state/store';
import type { Theme } from '../state/theme';
import { mixPalette, readPalette, type ColourToken, type Palette } from './colours';
import { addBuildingLayers, addGroundLayers, addLabelLayers, LAYER, recolourContext, setBuildingsOpacity, setFlatBuildings, setGhosts } from './contextLayers';
import { loadBasemaps, mergeStyles, setFade, showTheme, STYLE_URLS, warmUp, type Basemap } from './basemap';
import { bearingFromRoad, linesOutsideCircle } from './geometry';
import { makeProjection } from '../data/geo';
import { roadLabelData, siteGeoJson } from './geojson';
import { Overlay3D, OVERLAY_LAYER, type OverlayPart } from './overlay3d';
import { addPlotFill, addPlotLines, EMPTY_PLOT, PLOT_LAYER, recolourPlot, updatePlot, type PlotView } from './plotLayers';
import { emptySolids, OPACITY_FADE, putSolids, recolourSolids, solidLayerId, type Solid, type SolidLayerOptions, type SolidSet } from './solidLayers';
import { FrontBuildings, type FrontView } from './frontBuildings';

// MapLibre 6 loads its worker from a separate file; Vite bundles it and gives its address.
setWorkerUrl(workerUrl);

/** Length of the theme change, ms (the panels use the same). */
export const THEME_FADE = 240;
/** A fit is redone when the panels or the building's height change this soon after it, ms. */
const REFIT_WINDOW = 2500;
const EARTH = 40075016.686;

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
  /** The colours the map is drawn in now; between two themes while the theme changes. */
  private palette: Palette | null = null;
  private basemap: Basemap | null = null;
  private fade = THEME_FADE;
  private tween = 0;
  /** Tokens each solid layer uses, for recolouring. */
  private readonly tones = new Map<string, ColourToken[]>();
  /** Height of the tallest thing drawn on the plot, m: what a fit keeps in view. */
  private frameHeight = 0;
  /**
   * The last fit, redone if the panels or the building's height change soon after. `side` is the bearing
   * the clearest side was chosen around (the road side), or null when the bearing was given.
   */
  private lastFit: { points: readonly LngLat[]; bearing: number; at: number; side: number | null } | null = null;
  /** Buildings between the camera and the plot, drawn see-through. */
  private readonly front: FrontBuildings;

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
    this.front = new FrontBuildings(this.map);
    this.front.onOutlines = (segments) => this.overlay.set('front', segments.length ? { lines: [{ segments, colour: '--crossing-outline', alpha: 0.8, width: 1.5 }] } : null);
    this.map.on('style.load', () => this.install());
    // The dark base map names a "wood-pattern" fill its sprite does not carry. Supply an empty (transparent)
    // image for any such name, so the layer draws nothing, as before, without a console warning.
    this.map.setMissingStyleImageResolver((id) => {
      if (!this.map.hasImage(id)) this.map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    this.loadStyle();
    this.installOrbit();
    // Once the user moves the map, a late refit must not pull the camera away.
    // (The camera's own moves fire the same events without an originalEvent.)
    for (const ev of ['dragstart', 'wheel', 'touchstart', 'rotatestart', 'pitchstart'] as const) {
      this.map.on(ev, (e: { originalEvent?: Event }) => {
        if (e.originalEvent) this.lastFit = null;
      });
    }
    // For the headless checks only: the map, so a script can wait for it to settle.
    if (import.meta.env.DEV || import.meta.env.VITE_SCENE_PROBE) (window as unknown as { __map?: MlMap }).__map = this.map;
    // For the headless checks only: the controller, so a script can turn the see-through buildings off and on.
    if (import.meta.env.DEV) (window as unknown as { __ctl?: MapController }).__ctl = this;
  }

  destroy(): void {
    cancelAnimationFrame(this.tween);
    for (const off of this.orbitOff) off();
    this.front.destroy();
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
    setBuildingsOpacity(this.map, opacity);
  }

  /** Keeps road and station names out of a circle round the plot, where they would paint over the result. */
  setLabelClearance(c: { centre: LngLat; radius: number } | null): void {
    // Rebuilding the road names re-cuts every road line, so a small move is let pass (a corner drag moves the
    // centre a little on every answer): within 8 m, and a radius no larger and at most 15 m smaller. The
    // 25 m margin round the plot covers the difference.
    const old = this.clearance;
    const close = c && old && Math.hypot(...makeProjection(old.centre).toXY(c.centre)) < 8 && c.radius <= old.radius && c.radius > old.radius - 15;
    if (close || (!c && !old)) return;
    this.clearance = c;
    this.applyClearance();
  }

  /**
   * Changes the theme in place: no style reload. The base map cross-fades between its light and dark
   * layers, and every layer of the app is recoloured step by step over THEME_FADE ms (at once with
   * reduced motion).
   */
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    if (!this.installed || !this.palette) return;
    const from = this.palette;
    const to = readPalette();
    const fade = reducedMotion() ? 0 : THEME_FADE;
    if (this.basemap) {
      if (fade !== this.fade) setFade(this.map, this.basemap, fade);
      showTheme(this.map, this.basemap, theme, to['--map-ground']);
    } else if (this.map.getLayer('background')) this.map.setPaintProperty('background', 'background-color', to['--map-ground']);
    this.fade = fade;
    this.setLight();
    cancelAnimationFrame(this.tween);
    if (!fade) {
      this.applyPalette(to, 'all');
      return;
    }
    // Colours that vary per feature (the 3D buildings by height, the floors of a design) make MapLibre
    // re-read their source, so they are set once, to the new theme, at the start; every other colour and
    // the 3D lines step with the base map's fade.
    this.applyPalette(to, 'per-feature');
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / fade);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.applyPalette(t >= 1 ? to : mixPalette(from, to, e), 'uniform');
      if (t < 1) this.tween = requestAnimationFrame(step);
    };
    this.tween = requestAnimationFrame(step);
  }

  /** Draws the app's layers in a palette: those coloured per feature, those in one colour, or all. */
  private applyPalette(p: Palette, which: 'all' | 'uniform' | 'per-feature'): void {
    const uniform = which !== 'per-feature';
    const perFeature = which !== 'uniform';
    if (uniform) {
      this.palette = p;
      this.overlay.setPalette(p);
    }
    if (!this.installed) return;
    recolourPlot(this.map, p, { uniform, perFeature });
    if (this.contextAdded && uniform) recolourContext(this.map, p);
    for (const [id, tones] of this.tones) if (tones.length > 1 ? perFeature : uniform) recolourSolids(this.map, id, tones, p);
  }

  private setLight(): void {
    // A soft light from the upper left of the screen, so the faces of the 3D buildings and the allowed space
    // take different shades and read as volumes.
    this.map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: this.theme === 'dark' ? 0.3 : 0.42, position: [1.4, 210, 38] });
  }

  setSite(bundle: SiteBundle): void {
    if (this.bundle === bundle) return;
    const first = this.bundle === null;
    this.bundle = bundle;
    this.front.setSite(bundle.site, siteGeoJson(bundle));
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
    // Called when the plot settles (never per frame of a drag): the buildings that may stand in front of it.
    this.front.setPlot(this.plot.ring, [...ids, ...crossing]);
  }

  /** The point a plain drag turns the view around (the plot's centre), or null with no plot. */
  setOrbitTarget(at: LngLat | null): void {
    this.orbitTarget = at;
    this.syncFront();
  }

  /** Buildings are drawn see-through in front of the plot only in the 3D view of a finished plot. */
  private syncFront(): void {
    this.front.setEnabled(this.orbiting && this.contextAdded);
  }

  /** True when a plain drag orbits the plot: a plot exists, the view is 3D and no plot is being drawn. */
  get orbiting(): boolean {
    return this.orbitTarget !== null && this.dimension === '3d' && !this.drawMode;
  }

  /** Turns the view by `deg` around the plot (or the view centre), easing unless motion is reduced. */
  turnBy(deg: number): void {
    // The user's own turn: a late refit must not undo it.
    this.lastFit = null;
    const around = this.orbitTarget ?? undefined;
    this.map.easeTo({ bearing: this.map.getBearing() + deg, around: around ? { lng: around[0], lat: around[1] } : undefined, duration: reducedMotion() ? 0 : 350 });
  }

  /** Tilts the view by `deg` within the orbit range. */
  tiltBy(deg: number): void {
    this.lastFit = null;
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
      this.lastFit = null;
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
      this.lastFit = null;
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
    this.syncFront();
  }

  /** Draws extruded solids under one layer id, replacing what that id drew before. */
  setSolids(layerId: string, solids: readonly Solid[], options: SolidLayerOptions = {}): void {
    const set = { solids, options };
    this.solids.set(layerId, set);
    if (this.installed && this.palette) this.tones.set(layerId, putSolids(this.map, layerId, set, this.palette, this.beforeFor(layerId), this.opacityFade()));
  }

  private opacityFade(): number {
    return reducedMotion() ? 0 : OPACITY_FADE;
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
  setSolidsBatch(layers: Readonly<Record<string, { solids: readonly Solid[]; opacity: number; gradient?: boolean }>>): void {
    // The design goes to MapLibre's worker first, so it is the first thing redrawn after a change.
    const ids = Object.keys(layers).sort((a, b) => Number(b === 'design') - Number(a === 'design'));
    for (const id of ids) {
      const next = layers[id];
      const prev = this.solids.get(id);
      if (!next.solids.length) {
        if (prev && prev.solids.length) this.clearSolids(id);
        continue;
      }
      if (prev && prev.solids === next.solids && prev.options.opacity === next.opacity) continue;
      this.setSolids(id, next.solids, { opacity: next.opacity, gradient: next.gradient });
    }
  }

  /** Empties a solid layer; the layer itself stays, so the next solids are only new data. */
  clearSolids(layerId: string): void {
    const prev = this.solids.get(layerId);
    if (!prev) return;
    this.solids.set(layerId, { solids: [], options: prev.options });
    if (this.installed) emptySolids(this.map, layerId);
  }

  /** Space kept clear by the panels floating over the map, in pixels. */
  setPadding(p: Padding): void {
    const same = p.top === this.padding.top && p.right === this.padding.right && p.bottom === this.padding.bottom && p.left === this.padding.left;
    this.padding = p;
    this.overlay.setClear(p);
    // A fit asked for in the same change that opens a panel ran with the old padding: redo it.
    if (!same) this.refit();
  }

  /** The middle of the part of the map no panel covers, in pixels from the map's top left. */
  freeCentre(): { x: number; y: number } {
    const canvas = this.map.getCanvas();
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const p = this.padding;
    const x = p.left + p.right < W - 80 ? p.left + (W - p.left - p.right) / 2 : W / 2;
    const y = p.top + p.bottom < H - 80 ? p.top + (H - p.top - p.bottom) / 2 : H / 2;
    return { x: Math.round(x), y: Math.round(y) };
  }

  /** Height of the tallest thing drawn on the plot, m; a fit keeps it in view. */
  setFrameHeight(h: number): void {
    if (Math.abs(h - this.frameHeight) < 0.5) return;
    this.frameHeight = h;
    this.front.setTop(h);
    this.refit();
  }

  private refit(): void {
    const f = this.lastFit;
    if (!f || performance.now() - f.at >= REFIT_WINDOW) return;
    // The building's height may have arrived since: the clearest side is chosen again for it.
    const bearing = f.side === null ? f.bearing : this.clearestSide(f.points, f.side);
    this.fitTo(f.points, bearing, false, f.at);
    if (this.lastFit) this.lastFit.side = f.side;
  }

  setDimension(d: Dimension): void {
    if (d === this.dimension) return;
    this.dimension = d;
    this.applyFlat();
    this.syncFront();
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

  /**
   * Fits the camera to some points (a plot, or the zone), keeping clear of the panels. In 3D the fit is
   * worked out for the tilted view and keeps the building's full height in frame: MapLibre's own fit
   * ignores tilt and height, so a tall building ran off the top and the plot sat low or small.
   */
  fitTo(points: readonly LngLat[], bearing = this.map.getBearing(), instant = false, at = performance.now()): void {
    if (!points.length) return;
    this.lastFit = { points, bearing, at, side: null };
    const v = this.fitView(points, bearing);
    if (v) this.map.easeTo({ center: v.centre, zoom: v.zoom, pitch: v.pitch, bearing, duration: instant || reducedMotion() ? 0 : 800 });
  }

  /**
   * Frames a plot from its clearest side: of the view from across the road (`roadBearing`, or the current
   * bearing with no road) and the views from the other three sides, the one with the fewest and lowest
   * existing buildings standing in front of the plot. The road view wins a tie.
   */
  fitPlot(points: readonly LngLat[], roadBearing: number | null, instant = false): void {
    if (!points.length) return;
    const side = roadBearing ?? this.map.getBearing();
    this.fitTo(points, this.clearestSide(points, side), instant);
    if (this.lastFit) this.lastFit.side = side;
  }

  /** Of the four sides around `side` (it first), the bearing with the clearest view of the plot. */
  private clearestSide(points: readonly LngLat[], side: number): number {
    if (this.dimension !== '3d' || this.drawMode) return side;
    const turn = (d: number) => ((((side + d) % 360) + 540) % 360) - 180;
    return this.front.clearestBearing([0, 90, 180, 270].map(turn), (b) => this.fitView(points, b));
  }

  /** The camera a fit to some points at a bearing would set, or null before the map has a size. */
  private fitView(points: readonly LngLat[], bearing: number): FrontView | null {
    const canvas = this.map.getCanvas();
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (!W || !H) return null;
    const phone = W < 700;
    const m = phone ? 16 : 40;
    const p = this.padding;
    // Keep the padding inside the canvas.
    const room = (a: number, b: number, size: number) => (a + b + 2 * m < size - 80 ? [a + m, b + m] : [m, m]);
    const [left, right] = room(p.left, p.right, W);
    // On a phone the plot's near corners sit just above the sheet: keep a little more room under them.
    const [top, bottom] = room(p.top, p.bottom + (phone ? 28 : 0), H);
    const pitch = this.dimension === '3d' && !this.drawMode ? PITCH_3D : 0;
    const rad = (pitch * Math.PI) / 180;
    const b = (bearing * Math.PI) / 180;
    const centre = points.reduce<[number, number]>((s, q) => [s[0] + q[0] / points.length, s[1] + q[1] / points.length], [0, 0]);
    const proj = makeProjection(centre);
    // Screen axes on the ground: right, and up (away from the camera).
    const rightAx = [Math.cos(b), -Math.sin(b)];
    const upAx = [Math.sin(b), Math.cos(b)];
    // Where each point lands on screen, in metres (tilted view drawn without perspective): ground points,
    // and the same points raised to the building's height.
    const rise = this.dimension === '3d' && this.plot.ring.length ? this.frameHeight * Math.sin(rad) : 0;
    let u0 = Infinity;
    let u1 = -Infinity;
    let s0 = Infinity;
    let s1 = -Infinity;
    for (const q of points) {
      const [x, y] = proj.toXY(q);
      const u = x * rightAx[0] + y * rightAx[1];
      const s = (x * upAx[0] + y * upAx[1]) * Math.cos(rad);
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      s0 = Math.min(s0, s);
      s1 = Math.max(s1, s + rise);
    }
    // Perspective makes the near side larger than the far side: leave a share for it in 3D.
    const slack = pitch ? (phone ? 1.28 : 1.18) : 1;
    const availW = Math.max(40, W - left - right);
    const availH = Math.max(40, H - top - bottom);
    const mpp = Math.max(((u1 - u0) * slack) / availW, ((s1 - s0) * slack) / availH, 0.05);
    const maxZoom = pitch ? 18.1 : 18.6;
    const zoom = Math.min(maxZoom, Math.log2((EARTH * Math.cos((centre[1] * Math.PI) / 180)) / (512 * mpp)));
    const mppAt = (EARTH * Math.cos((centre[1] * Math.PI) / 180)) / (512 * 2 ** zoom);
    // The free area's centre sits (left - right) / 2 px right and (top - bottom) / 2 px below the screen centre.
    const uc = (u0 + u1) / 2 - ((left - right) / 2) * mppAt;
    const sc = (s0 + s1) / 2 + ((top - bottom) / 2) * mppAt;
    const v = pitch ? sc / Math.cos(rad) : sc;
    const target = proj.toLngLat([uc * rightAx[0] + v * upAx[0], uc * rightAx[1] + v * upAx[1]]);
    return { centre: target, zoom, pitch, bearing };
  }

  /** Back to the plot from its clearest side (or to the whole zone from the default angle). */
  resetView(instant = false): void {
    if (!this.plot.ring.length) {
      this.fitTo(this.bundle?.site.zone.polygons.flatMap((p) => p[0]) ?? [], BEARING, instant);
      return;
    }
    const roads = this.plot.edges.flatMap((e, i) => (e.kind === 'road' ? [i] : []));
    this.fitPlot(this.plot.ring, bearingFromRoad(this.plot.ring, roads) ?? BEARING, instant);
  }

  zoomBy(delta: number): void {
    this.lastFit = null;
    this.map.easeTo({ zoom: this.map.getZoom() + delta, duration: reducedMotion() ? 0 : 250 });
  }

  resetNorth(): void {
    this.lastFit = null;
    this.map.easeTo({ bearing: 0, duration: reducedMotion() ? 0 : 300 });
  }

  /** Loads the base map once, with both themes in it; the theme is never switched by reloading it. */
  private loadStyle(): void {
    const fade = reducedMotion() ? 0 : THEME_FADE;
    this.fade = fade;
    loadBasemaps()
      .then(({ light, dark }) => {
        this.basemap = mergeStyles(light, dark, this.theme, readPalette()['--map-ground'], fade);
        this.map.setStyle(this.basemap.style);
      })
      .catch(() => {
        // The style files could not be read here: let MapLibre try the theme's own style.
        this.map.setStyle(STYLE_URLS[this.theme]);
      });
  }

  private install(): void {
    const c = readPalette();
    this.palette = c;
    this.overlay.setPalette(c);
    this.setLight();
    const firstSymbol = this.map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    addPlotFill(this.map, c, firstSymbol);
    addPlotLines(this.map, c);
    this.map.addLayer(this.overlay, PLOT_LAYER.casing);
    this.installed = true;
    if (this.bundle) this.addContext();
    const ids = [...this.order.filter((id) => this.solids.has(id)), ...[...this.solids.keys()].filter((id) => !this.order.includes(id))];
    for (const id of ids) {
      const set = this.solids.get(id);
      if (set) this.tones.set(id, putSolids(this.map, id, set, c, OVERLAY_LAYER, this.opacityFade()));
    }
    updatePlot(this.map, this.plot);
    // The theme may have changed while the style was loading.
    if (this.basemap) {
      const base = this.basemap;
      showTheme(this.map, base, this.theme, c['--map-ground']);
      this.map.once('idle', () => {
        warmUp(this.map, base, this.theme, () => this.theme);
        this.map.once('render', () => setFade(this.map, base, this.fade));
      });
    }
  }

  private addContext(): void {
    if (!this.bundle) return;
    const c = this.palette ?? readPalette();
    const geo = siteGeoJson(this.bundle);
    addGroundLayers(this.map, geo, c, PLOT_LAYER.fill);
    addBuildingLayers(this.map, geo, c, PLOT_LAYER.casing);
    addLabelLayers(this.map, geo, c);
    this.contextAdded = true;
    setGhosts(this.map, this.ghosts, this.crossing);
    setFlatBuildings(this.map, this.flat);
    if (this.contextOpacity !== 1) setBuildingsOpacity(this.map, this.contextOpacity);
    this.applyClearance();
    this.front.reapply();
    this.syncFront();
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

// Existing buildings between the camera and the plot, drawn see-through (occlusion.ts decides which).
// Map glue: the solid building layers drop a front building to the ground through feature state (no
// filter change, so no tile is rebuilt), and a small source of its own draws it see-through with its
// footprint outlined; its roof outline is a 3D line in the overlay. Recomputed when the camera stops and,
// throttled, while it moves.

import type { GeoJSONSource, Map as MlMap, MapSourceDataEvent } from 'maplibre-gl';
import type { Feature, Polygon } from 'geojson';
import type { LngLat, SiteData } from '../types';
import { makeProjection, type Projection } from '../data/geo';
import type { SiteGeoJson } from './geojson';
import { UNKNOWN_HEIGHT_M } from './geojson';
import type { Segment } from './geometry';
import { LAYER } from './contextLayers';
import { cameraAt, clearestBearing, frontOf, MARGIN_M, prismOf, targetOf, type Prism, type Target, type V3 } from './occlusion';

/** Buildings farther than this from the plot's centre are never in front of it, m. */
const REACH_M = 1200;
/** Longest wait for the see-through copy to load before its solid building is dropped anyway, ms. */
const SWAP_WAIT_MS = 300;
/** Time between two recomputations while the camera moves, ms. */
export const FRONT_THROTTLE_MS = 120;
const EARTH = 40075016.686;

export interface FrontView {
  /** Centre of the view on the ground, zoom, bearing and pitch, as MapLibre takes them. */
  centre: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
}

export class FrontBuildings {
  private readonly map: MlMap;
  private site: SiteData | null = null;
  private geo: SiteGeoJson | null = null;
  private byId = new Map<number, Feature<Polygon>>();
  /** Buildings whose see-through copy is on its way: their solid stays until it is drawn. */
  private pending = new Set<number>();
  private swapTimer = 0;
  private proj: Projection | null = null;
  private ring: LngLat[] = [];
  private hidden = new Set<number>();
  private top = 0;
  private prisms: Prism[] = [];
  private target: Target | null = null;
  private held: Target | null = null;
  private front = new Set<number>();
  private enabled = false;
  private last = 0;
  private timer = 0;
  /** Roof outlines of the see-through buildings, for the overlay. */
  onOutlines: ((segments: Segment[]) => void) | null = null;

  private readonly onMove = () => this.schedule();
  private readonly onEnd = () => this.update();
  private readonly onData = (e: MapSourceDataEvent) => {
    if (this.pending.size && e.sourceId === LAYER.front && this.map.isSourceLoaded(LAYER.front)) this.swap();
  };

  constructor(map: MlMap) {
    this.map = map;
    map.on('move', this.onMove);
    map.on('moveend', this.onEnd);
    map.on('sourcedata', this.onData);
  }

  setSite(site: SiteData, geo: SiteGeoJson): void {
    this.site = site;
    if (geo !== this.geo) this.byId = new Map(geo.buildings.features.map((f) => [f.properties?.id as number, f]));
    this.geo = geo;
    this.rebuild();
  }

  /** The plot, and the building ids already handled on it (cleared or crossing). */
  setPlot(ring: readonly LngLat[], hidden: readonly number[]): void {
    this.ring = [...ring];
    this.hidden = new Set(hidden);
    this.rebuild();
  }

  /** Height of the tallest thing drawn on the plot, m. */
  setTop(top: number): void {
    if (Math.abs(top - this.top) < 0.5) return;
    this.top = top;
    this.retarget();
    this.update();
  }

  /** Off while drawing, in 2D and with no plot: nothing is drawn see-through then. */
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    this.update();
  }

  /** Ids drawn see-through now. */
  get ids(): ReadonlySet<number> {
    return this.front;
  }

  private rebuild(): void {
    this.prisms = [];
    this.proj = null;
    if (this.site && this.ring.length >= 3) {
      const n = this.ring.length;
      const centre: LngLat = [this.ring.reduce((s, p) => s + p[0], 0) / n, this.ring.reduce((s, p) => s + p[1], 0) / n];
      const proj = makeProjection(centre);
      this.proj = proj;
      const dLat = REACH_M / 110574;
      const dLng = REACH_M / (111320 * Math.cos((centre[1] * Math.PI) / 180));
      for (const b of this.site.buildings) {
        if (this.hidden.has(b.id)) continue;
        const outer = b.rings[0];
        if (!outer || outer.length < 3) continue;
        const [x, y] = outer[0];
        if (Math.abs(x - centre[0]) > dLng || Math.abs(y - centre[1]) > dLat) continue;
        this.prisms.push(prismOf(b.id, outer.map(proj.toXY), b.h ?? UNKNOWN_HEIGHT_M));
      }
    }
    this.retarget();
    this.update();
  }

  private retarget(): void {
    if (!this.proj || this.ring.length < 3) {
      this.target = null;
      this.held = null;
      return;
    }
    const xy = this.ring.map(this.proj.toXY);
    this.target = targetOf(xy, this.top);
    this.held = targetOf(xy, this.top, MARGIN_M);
  }

  /** Camera position for a view, in the plot's local metres. */
  private cameraOf(v: FrontView): V3 | null {
    if (!this.proj) return null;
    const canvas = this.map.getCanvas();
    const H = canvas.clientHeight;
    if (!H) return null;
    const fov = (this.map.getVerticalFieldOfView() * Math.PI) / 180;
    const px = (0.5 * H) / Math.tan(fov / 2);
    const mpp = (EARTH * Math.cos((v.centre[1] * Math.PI) / 180)) / (512 * 2 ** v.zoom);
    return cameraAt(this.proj.toXY(v.centre), px * mpp, v.bearing, v.pitch);
  }

  /** The camera now. */
  private camera(): V3 | null {
    const c = this.map.getCenter();
    return this.cameraOf({ centre: [c.lng, c.lat], zoom: this.map.getZoom(), bearing: this.map.getBearing(), pitch: this.map.getPitch() });
  }

  /**
   * Of some bearings (the first preferred on a tie), the one whose view has the fewest and lowest
   * buildings in front of the plot. `viewFor` gives the view a fit at that bearing would make.
   */
  clearestBearing(candidates: readonly number[], viewFor: (bearing: number) => FrontView | null): number {
    if (!this.target || !this.prisms.length) return candidates[0];
    return clearestBearing(candidates, this.prisms, this.target, (b) => {
      const v = viewFor(b);
      return v ? this.cameraOf(v) : null;
    });
  }

  private schedule(): void {
    if (!this.enabled && !this.front.size) return;
    const wait = FRONT_THROTTLE_MS - (performance.now() - this.last);
    if (wait <= 0) {
      this.update();
      return;
    }
    if (!this.timer) this.timer = window.setTimeout(() => this.update(), wait);
  }

  /** Recomputes the see-through set and applies a change, if any. */
  update(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.last = performance.now();
    let next = new Set<number>();
    if (this.enabled && this.target && this.held) {
      const cam = this.camera();
      if (cam) next = frontOf(this.prisms, cam, this.target, this.held, this.front);
    }
    if (next.size === this.front.size && [...next].every((id) => this.front.has(id))) return;
    this.apply(next);
  }

  /**
   * A building leaving the set turns solid at once (its see-through copy, still drawn a moment, sits inside
   * it). A building joining keeps its solid until its see-through copy has loaded, so it never vanishes for
   * a frame in between.
   */
  private apply(next: Set<number>): void {
    const map = this.map;
    const source = map.getSource(LAYER.buildings) ? LAYER.buildings : null;
    if (source) for (const id of this.front) if (!next.has(id)) map.removeFeatureState({ source, id }, 'front');
    for (const id of next) if (!this.front.has(id)) this.pending.add(id);
    for (const id of this.pending) if (!next.has(id)) this.pending.delete(id);
    this.front = next;
    const features: Feature<Polygon>[] = [];
    for (const id of next) {
      const f = this.byId.get(id);
      if (f) features.push(f);
    }
    const front = map.getSource(LAYER.front) as GeoJSONSource | undefined;
    front?.setData({ type: 'FeatureCollection', features });
    window.clearTimeout(this.swapTimer);
    if (this.pending.size) this.swapTimer = window.setTimeout(() => this.swap(), front ? SWAP_WAIT_MS : 0);
    const segments: Segment[] = [];
    for (const f of features) {
      const h = Number(f.properties?.height ?? 0);
      const ring = f.geometry.coordinates[0] as LngLat[];
      for (let i = 0; i + 1 < ring.length; i++) segments.push({ a: [ring[i][0], ring[i][1], h], b: [ring[i + 1][0], ring[i + 1][1], h] });
    }
    this.onOutlines?.(segments);
    if (import.meta.env.DEV) (window as unknown as { __front?: number[] }).__front = [...next];
  }

  /** Drops the solids of the buildings whose see-through copy is now drawn. */
  private swap(): void {
    window.clearTimeout(this.swapTimer);
    const source = this.map.getSource(LAYER.buildings) ? LAYER.buildings : null;
    if (source) for (const id of this.pending) this.map.setFeatureState({ source, id }, { front: true });
    this.pending.clear();
  }

  /** Puts the solid layers' feature state back after the building source was added again. */
  reapply(): void {
    const ids = this.front;
    this.front = new Set();
    this.apply(ids);
  }

  destroy(): void {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.swapTimer);
    this.map.off('sourcedata', this.onData);
    this.map.off('move', this.onMove);
    this.map.off('moveend', this.onEnd);
  }
}

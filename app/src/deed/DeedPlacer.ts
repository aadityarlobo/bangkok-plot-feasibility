// The map side of placing a deed plot: the plot follows the pointer, north up and at the deed's area; near a
// road its road edge lands on the road's legal line and the plot turns by at most 25 degrees to lie along it
// (geometry.placeShape). A press (click, tap, or Space at the keyboard cross) places it as an ordinary plot.

import type { Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '../types';
import { makeProjection, type Projection } from '../data/geo';
import { shownRoadName } from '../data/placeNames';
import type { SnapIndex } from '../snap/snap';
import { useCaseStore } from '../state/store';
import { HINT, useDrawFlow } from '../state/drawFlow';
import { DRAW_MIN_ZOOM } from '../state/view';
import { metresPerPixel, type DrawPreview } from '../scene/DrawTools';
import { placeShape } from './geometry';
import { cornersOnMap, roadLineNear } from './onMap';
import { useDeedStore } from './deedStore';

/** How far from the pointer a road line is looked for, on screen, px; kept between 10 and 40 m. */
const ROAD_REACH_PX = 60;
const ROAD_REACH_MIN_M = 10;
const ROAD_REACH_MAX_M = 40;

export const DEED_HINT = {
  noRoad: 'No road line in reach at this turn. Move the plot to its road or turn it.',
  noRoadEdge: 'No road edge was read, so the plot is placed by its middle.',
} as const;

export class DeedPlacer {
  private proj: Projection | null = null;
  private last: LngLat | null = null;
  /** A mouse has hovered the map since placing began; until then the plot follows the map's centre. */
  private hovered = false;
  private readonly unsubscribe: () => void;
  private readonly map: MlMap;
  private readonly getIndex: () => SnapIndex | null;
  private readonly onPreview: (p: DrawPreview | null) => void;
  /** Milliseconds spent in the last pointer move, for the headless checks. */
  lastMoveMs = 0;

  constructor(map: MlMap, getIndex: () => SnapIndex | null, onPreview: (p: DrawPreview | null) => void) {
    this.map = map;
    this.getIndex = getIndex;
    this.onPreview = onPreview;
    // The turn buttons move the plot under a still pointer.
    const unsub = useDeedStore.subscribe((s, prev) => {
      if (s.turnDeg !== prev.turnDeg && this.active()) this.move(this.hovered && this.last ? this.last : this.centre());
    });
    // On a touch screen nothing hovers: the plot stays in the middle of the open map while it is moved.
    const onMapMove = () => {
      if (this.active() && !this.hovered) this.move(this.centre());
    };
    map.on('move', onMapMove);
    this.unsubscribe = () => {
      unsub();
      map.off('move', onMapMove);
    };
  }

  destroy(): void {
    this.unsubscribe();
  }

  /** The mouse moved over the map. */
  hover(raw: LngLat): void {
    this.hovered = true;
    this.move(raw);
  }

  active(): boolean {
    const s = useCaseStore.getState();
    return s.drawing && s.drawWay === 'deed';
  }

  /** Forgets the pointer and the preview (on entering or leaving placing). */
  reset(): void {
    this.proj = null;
    this.last = null;
    this.hovered = false;
    this.onPreview(null);
  }

  /** The middle of the open map (clear of panels), as the keyboard cross uses. */
  private centre(): LngLat {
    const c = this.freeCentre?.() ?? null;
    const ll = c ? this.map.unproject([c.x, c.y]) : this.map.getCenter();
    return [ll.lng, ll.lat];
  }

  /** Set by the map view: the screen point in the middle of the open map. */
  freeCentre: (() => { x: number; y: number }) | null = null;

  private compute(raw: LngLat) {
    const d = useDeedStore.getState();
    if (!d.shape || d.area === null) return null;
    if (!this.proj) this.proj = makeProjection(raw);
    const proj = this.proj;
    const index = this.getIndex();
    const reach = Math.min(ROAD_REACH_MAX_M, Math.max(ROAD_REACH_MIN_M, ROAD_REACH_PX * metresPerPixel(this.map)));
    const road = index && d.shape.roadFirst ? roadLineNear(index, proj, raw, reach) : null;
    const place = placeShape(d.shape, d.turnDeg, proj.toXY(raw), road);
    return { place, proj, area: d.area, roadFirst: d.shape.roadFirst, roadName: road?.roadName ?? null };
  }

  private hint(hint: string | null, problem = false): void {
    const f = useDrawFlow.getState();
    if (f.hint !== hint || f.problem !== problem) useDrawFlow.setState({ hint, problem });
  }

  move(raw: LngLat): void {
    const t0 = performance.now();
    this.last = raw;
    const c = this.compute(raw);
    if (!c) return;
    this.onPreview({ points: c.place.points.map((p) => c.proj.toLngLat(p)), roadEdge: c.roadFirst });
    if (!c.roadFirst) this.hint(DEED_HINT.noRoadEdge);
    else if (c.place.onRoad) this.hint(`Road edge on ${shownRoadName(c.roadName) ?? 'the road'}.`);
    else this.hint(DEED_HINT.noRoad);
    this.lastMoveMs = performance.now() - t0;
  }

  press(raw: LngLat): void {
    if (this.map.getZoom() < DRAW_MIN_ZOOM) {
      this.hint(HINT.zoom, true);
      return;
    }
    const c = this.compute(raw);
    if (!c) return;
    const corners = cornersOnMap(c.place.points, c.proj, c.area);
    useDeedStore.getState().placed();
    this.reset();
    this.hint(null);
    useCaseStore.getState().makeDeedPlot(corners, c.area);
  }
}

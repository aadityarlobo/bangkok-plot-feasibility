// The map side of making a plot: corner snapping (placing and dragging), "From the road" and "From a building".
// Draws a mark at the snapped point with its label near the pointer, and the live frontage, depth and area
// labels. Nothing here touches the case while a shape is being pulled, so the engine does not run per move;
// the plot goes into the store once, when it is made.
//
// "From the road" (rules as built):
//   1. Start: a press near a road (within START_REACH_PX, 8 to 25 m) snaps to that road's legal road line, or to
//      its surveyed surface edge when it has no legal width (snap.ts, rules R1 and R2). Elsewhere: "Start on a
//      road edge", and the step stays.
//   2. Frontage: the end follows the same road line on the same side, wherever the pointer goes (R3). The
//      frontage is the straight line between the two points, rounded to 0.1 m; where the road bends a hint
//      says so (R4). Under 4 m is refused with the length. Mouse: drag and release, or press, move and press
//      again. Touch: tap the start, then tap the end.
//   3. Depth: a rectangle at right angles to the frontage grows to the pointer, only on the side away from the
//      road, rounded to 0.1 m. Under 4 m is refused. The press makes an ordinary four-corner plot, road edge first.
//   Back goes one step back; Escape and Cancel leave drawing and put back the plot from before.

import type { Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '../types';
import { lngLatArea, makeProjection } from '../data/geo';
import { formatOneDp, formatRaiNganWah } from '../data/units';
import { buildingIndexAt, followRoad, outlineOfBuilding, outlineOfBuildingAt, roadTrack, snapPoint, snapToRoad, type RoadStart, type RoadTrack, type SnapContext, type SnapIndex, type SnapResult } from '../snap/snap';
import { useCaseStore } from '../state/store';
import { HINT, useDrawFlow, type RoadStep } from '../state/drawFlow';
import { depthTo, frameFrom, lengthBetween, rectCorners, rectPoints, sideRefusal, type RectFrame } from '../state/roadRect';
import { DRAW_MIN_ZOOM } from '../state/view';

/** Corner snapping reach on screen, px, and its cap on the ground, m. */
export const SNAP_PX = 12;
export const SNAP_CAP_M = 3;
/** How far from a road a press may start a frontage, px, kept between 8 and 25 m on the ground. */
const START_REACH_PX = 36;
const START_REACH_MIN_M = 8;
const START_REACH_MAX_M = 25;
/** A press that moves less than this is a click, px. */
const CLICK_PX = 4;
const TAP_PX = 10;
/** How long a snap label stays after a tap, ms. */
const TAP_LABEL_MS = 1500;
const EARTH = 40075016.686;

/** Ground metres per screen pixel at the map's centre (the camera looks straight down while drawing). */
export function metresPerPixel(map: MlMap): number {
  const lat = map.getCenter().lat;
  return (EARTH * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
}

const round1 = (m: number): number => Math.round(m * 10) / 10;

/** What the drawing tools add to the plot layers: a road plot being pulled, or a building's outline under the pointer. */
export interface DrawPreview {
  /** Corners of the shape, open; two for a frontage, four for the rectangle, more for a building. */
  points: LngLat[];
  /** The first edge is a road edge (drawn in the road colour). */
  roadEdge: boolean;
}

type RoadState = { step: 'start' } | { step: 'frontage'; start: RoadStart; track: RoadTrack } | { step: 'depth'; start: RoadStart; frame: RectFrame; frontage: number };

export class DrawTools {
  private readonly map: MlMap;
  private readonly getIndex: () => SnapIndex | null;
  private readonly onPreview: (p: DrawPreview | null) => void;
  private readonly layer: HTMLDivElement;
  private readonly mark: HTMLDivElement;
  private readonly tag: HTMLDivElement;
  /** Measure labels; `away` is a point on the shape's inside: the label sits just outside, clear of the line. */
  private readonly labels: { el: HTMLDivElement; at: LngLat | null; away: LngLat | null }[];
  private readonly cross: HTMLDivElement;
  /** The faint suggested fourth corner, corner by corner. */
  private readonly suggest: HTMLDivElement;
  private suggestAt: LngLat | null = null;
  private road: RoadState = { step: 'start' };
  /** The building under the pointer in "From a building", or -1. */
  private hoverBuilding = -1;
  private markAt: LngLat | null = null;
  private tagAt: { x: number; y: number } | null = null;
  private tagTimer = 0;
  private lastPointer: 'mouse' | 'touch' | 'pen' = 'mouse';
  private press: { x: number; y: number; from: RoadStep; moved: boolean } | null = null;
  private tap: { id: number; x: number; y: number } | null = null;
  private pointers = 0;
  private readonly off: (() => void)[] = [];
  /** Milliseconds spent in the last pointer move, and in its snapping alone, for the headless checks. */
  lastMoveMs = 0;
  lastSnapMs = 0;

  constructor(map: MlMap, getIndex: () => SnapIndex | null, onPreview: (p: DrawPreview | null) => void) {
    this.map = map;
    this.getIndex = getIndex;
    this.onPreview = onPreview;
    const layer = document.createElement('div');
    layer.className = 'draw-layer';
    layer.setAttribute('aria-hidden', 'true');
    this.layer = layer;
    this.mark = this.el('snap-mark');
    this.tag = this.el('scene-label snap-tag');
    this.labels = [0, 1, 2].map(() => ({ el: this.el('scene-label draw-measure'), at: null, away: null }));
    this.cross = this.el('draw-cross');
    this.suggest = this.el('snap-suggest');
    map.getContainer().appendChild(layer);
    const place = () => this.place();
    map.on('move', place);
    map.on('resize', place);
    this.off.push(() => {
      map.off('move', place);
      map.off('resize', place);
    });
    this.installPointer();
    useDrawFlow.setState({ back: () => this.back() });
  }

  destroy(): void {
    window.clearTimeout(this.tagTimer);
    for (const f of this.off) f();
    this.layer.remove();
  }

  private el(className: string): HTMLDivElement {
    const d = document.createElement('div');
    d.className = className;
    d.style.visibility = 'hidden';
    this.layer.appendChild(d);
    return d;
  }

  // ------------------------------------------------------------------ marks and labels

  private place(): void {
    const put = (el: HTMLElement, at: LngLat | null) => {
      if (!at) {
        el.style.visibility = 'hidden';
        return;
      }
      const p = this.map.project(at);
      el.style.visibility = 'visible';
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    };
    put(this.mark, this.markAt);
    put(this.suggest, this.suggestAt);
    for (const l of this.labels) {
      put(l.el, l.at);
      if (!l.at || !l.away) continue;
      // Push the label out from the shape by half its own size plus a gap, so it never covers the line.
      const p = this.map.project(l.at);
      const q = this.map.project(l.away);
      const len = Math.hypot(p.x - q.x, p.y - q.y);
      if (len < 1e-6) continue;
      const ux = (p.x - q.x) / len;
      const uy = (p.y - q.y) / len;
      const reach = (Math.abs(ux) * l.el.offsetWidth) / 2 + (Math.abs(uy) * l.el.offsetHeight) / 2 + 6;
      l.el.style.transform = `translate(${(p.x + ux * reach).toFixed(1)}px, ${(p.y + uy * reach).toFixed(1)}px)`;
    }
    if (this.tagAt) {
      this.tag.style.visibility = 'visible';
      this.tag.style.transform = `translate(${(this.tagAt.x + 14).toFixed(1)}px, ${(this.tagAt.y - 12).toFixed(1)}px)`;
    } else this.tag.style.visibility = 'hidden';
  }

  /** Shows a snapped point and its label near the pointer; null hides both. */
  showSnap(at: LngLat | null, label: string | null, pointer: { x: number; y: number } | null, kind: 'road' | 'other' = 'other'): void {
    window.clearTimeout(this.tagTimer);
    this.markAt = at;
    this.mark.classList.toggle('is-road', kind === 'road');
    if (label && pointer) {
      if (this.tag.textContent !== label) this.tag.textContent = label;
      this.tagAt = pointer;
    } else this.tagAt = null;
    this.place();
  }

  /** The same, fading after a moment: for a tap, where no pointer hovers. */
  flashSnap(at: LngLat, label: string, kind: 'road' | 'other' = 'other'): void {
    const p = this.map.project(at);
    this.showSnap(at, label, { x: p.x, y: p.y }, kind);
    this.tagTimer = window.setTimeout(() => this.showSnap(null, null, null), TAP_LABEL_MS);
  }

  /** Shows the suggested fourth corner faintly; null hides it. */
  setSuggest(at: LngLat | null): void {
    if (at === this.suggestAt || (at && this.suggestAt && at[0] === this.suggestAt[0] && at[1] === this.suggestAt[1])) return;
    this.suggestAt = at;
    this.place();
  }

  hideSnap(): void {
    this.showSnap(null, null, null);
  }

  private setLabels(items: ({ at: LngLat; text: string; away?: LngLat } | null)[]): void {
    this.labels.forEach((l, i) => {
      const item = items[i] ?? null;
      l.at = item ? item.at : null;
      l.away = item?.away ?? null;
      if (item && l.el.textContent !== item.text) l.el.textContent = item.text;
    });
    this.place();
  }

  /** The keyboard's pointer while drawing: the cross at the centre of the open map. */
  setCross(at: { x: number; y: number } | null): void {
    this.cross.style.visibility = at ? 'visible' : 'hidden';
    if (at) this.cross.style.transform = `translate(${at.x}px, ${at.y}px)`;
  }

  // ------------------------------------------------------------------ corner snapping

  /** Snapping reach for a corner, m: 12 px on the ground, at most 3 m. */
  toleranceM(): number {
    return Math.min(SNAP_CAP_M, SNAP_PX * metresPerPixel(this.map));
  }

  /** The snapped point for a corner at `raw`, or null (snapping off, Alt held, nothing in reach, no index yet). */
  snapCorner(raw: LngLat, context: SnapContext, alt: boolean): SnapResult | null {
    const index = this.getIndex();
    if (!index || alt || !useCaseStore.getState().snapOn) return null;
    const t0 = performance.now();
    const hit = snapPoint(index, raw, this.toleranceM(), context);
    this.lastSnapMs = performance.now() - t0;
    return hit;
  }

  // ------------------------------------------------------------------ From the road

  get roadStep(): RoadStep {
    return this.road.step;
  }

  /** Back to the first step, with nothing drawn (on entering or leaving the road way). */
  resetRoad(): void {
    this.road = { step: 'start' };
    this.hoverBuilding = -1;
    this.press = null;
    this.onPreview(null);
    this.setLabels([]);
    this.hideSnap();
    useDrawFlow.setState({ step: 'start', hint: null, problem: false });
  }

  private setStep(step: RoadStep, hint: string | null = null, problem = false): void {
    useDrawFlow.setState({ step, hint, problem });
  }

  private hint(hint: string | null, problem = false): void {
    const f = useDrawFlow.getState();
    if (f.hint !== hint || f.problem !== problem) useDrawFlow.setState({ hint, problem });
  }

  /** One step back: from the depth to the frontage, from the frontage to the start. */
  back(): void {
    const r = this.road;
    if (r.step === 'depth') {
      this.road = { step: 'frontage', start: r.start, track: roadTrack(this.getIndex() as SnapIndex, r.start) };
      this.setStep('frontage');
      this.onPreview({ points: [r.start.at, r.start.at], roadEdge: true });
      this.setLabels([]);
    } else if (r.step === 'frontage') this.resetRoad();
  }

  private startReachM(): number {
    return Math.min(START_REACH_MAX_M, Math.max(START_REACH_MIN_M, START_REACH_PX * metresPerPixel(this.map)));
  }

  private roadStart(raw: LngLat): RoadStart | null {
    const index = this.getIndex();
    return index ? snapToRoad(index, raw, this.startReachM()) : null;
  }

  /** The frontage end for the pointer at `raw`, rounded to 0.1 m along the straight line. */
  private frontageEnd(r: Extract<RoadState, { step: 'frontage' }>, raw: LngLat): { b: LngLat; length: number; bend: boolean } {
    const end = followRoad(r.track, raw);
    const exact = lengthBetween(r.start.at, end.at);
    const length = round1(exact);
    if (exact < 1e-6) return { b: r.start.at, length: 0, bend: false };
    const p = makeProjection(r.start.at);
    const [x, y] = p.toXY(end.at);
    return { b: p.toLngLat([(x / exact) * length, (y / exact) * length]), length, bend: end.bend };
  }

  /** Live feedback for the pointer at `raw` (screen point `pt`). */
  roadMove(raw: LngLat, pt: { x: number; y: number }): void {
    const t0 = performance.now();
    const r = this.road;
    if (r.step === 'start') {
      const s = this.roadStart(raw);
      this.showSnap(s ? s.at : null, s ? s.label : null, s ? pt : null, 'road');
    } else if (r.step === 'frontage') {
      const { b, length, bend } = this.frontageEnd(r, raw);
      this.onPreview({ points: [r.start.at, b], roadEdge: true });
      this.showSnap(b, null, null, 'road');
      this.setLabels([{ at: mid(r.start.at, b), text: `Frontage ${formatOneDp(length)} m`, away: r.track.inward }]);
      this.hint(bend ? HINT.bend : null);
    } else {
      const depth = round1(depthTo(r.frame, raw));
      this.drawRect(r.frame, r.frontage, depth);
    }
    this.lastMoveMs = performance.now() - t0;
  }

  private drawRect(frame: RectFrame, frontage: number, depth: number): void {
    const pts = rectPoints(frame, frontage, depth);
    this.onPreview({ points: pts, roadEdge: true });
    this.showSnap(null, null, null);
    // The area of the corners as they will be stored (on the link grid), so it matches the plot once made.
    const area = depth > 0 ? lngLatArea(rectCorners(frame, frontage, depth)) : 0;
    // Inside points: the centre once the rectangle has depth; a point 1 m in from the road while it has none.
    const inside = depth > 0 ? mid(pts[0], pts[2]) : rectPoints(frame, frontage, 1)[3];
    const insideDepth = mid(pts[0], pts[3]);
    this.setLabels([
      { at: mid(pts[0], pts[1]), text: `Frontage ${formatOneDp(frontage)} m`, away: inside },
      { at: mid(pts[1], pts[2]), text: `Depth ${formatOneDp(depth)} m`, away: depth > 0 ? insideDepth : frame.origin },
      depth > 0 ? { at: mid(pts[0], pts[2]), text: `${formatOneDp(area)} sq m\n${formatRaiNganWah(area)}` } : null,
    ]);
  }

  /** A press (click, tap, release of a drag, or Space at the cross) at `raw`. */
  roadPress(raw: LngLat, pt: { x: number; y: number }): void {
    if (this.map.getZoom() < DRAW_MIN_ZOOM) {
      this.hint(HINT.zoom, true);
      return;
    }
    const r = this.road;
    if (r.step === 'start') {
      const s = this.roadStart(raw);
      if (!s) {
        this.hint(HINT.noRoad, true);
        return;
      }
      this.road = { step: 'frontage', start: s, track: roadTrack(this.getIndex() as SnapIndex, s) };
      this.setStep('frontage');
      this.roadMove(raw, pt);
      return;
    }
    if (r.step === 'frontage') {
      const { b, length, bend } = this.frontageEnd(r, raw);
      const refused = sideRefusal('frontage', length);
      if (refused) {
        this.hint(refused, true);
        return;
      }
      const frame = frameFrom(r.start.at, b, r.track.inward);
      if (!frame) return;
      this.road = { step: 'depth', start: r.start, frame, frontage: length };
      this.setStep('depth', bend ? HINT.bend : null);
      this.drawRect(frame, length, 0);
      return;
    }
    const depth = round1(depthTo(r.frame, raw));
    const refused = sideRefusal('depth', depth);
    if (refused) {
      this.hint(refused, true);
      return;
    }
    const { frame, frontage, start } = r;
    this.resetRoad();
    useCaseStore.getState().makeRoadPlot(frame, frontage, depth, start.road.id);
  }

  // ------------------------------------------------------------------ From a building

  /** The outline of the building under the pointer, as a preview; worked out again only when the building changes. */
  buildingMove(raw: LngLat): void {
    const t0 = performance.now();
    const index = this.getIndex();
    const b = index ? buildingIndexAt(index, raw) : -1;
    if (b !== this.hoverBuilding) {
      this.hoverBuilding = b;
      this.onPreview(index && b >= 0 ? { points: outlineOfBuilding(index, b), roadEdge: false } : null);
    }
    this.lastMoveMs = performance.now() - t0;
  }

  buildingPress(raw: LngLat): void {
    const index = this.getIndex();
    const outline = index ? outlineOfBuildingAt(index, raw) : null;
    if (!outline || outline.length < 3) {
      this.hint(HINT.noBuilding, true);
      return;
    }
    this.onPreview(null);
    this.hoverBuilding = -1;
    this.hint(null);
    useCaseStore.getState().makeBuildingPlot(outline);
  }

  // ------------------------------------------------------------------ pointer input for "From the road"

  private active(): boolean {
    const s = useCaseStore.getState();
    return s.drawing && s.drawWay === 'road';
  }

  private at(clientX: number, clientY: number): { raw: LngLat; pt: { x: number; y: number } } {
    const rect = this.map.getCanvas().getBoundingClientRect();
    const pt = { x: clientX - rect.left, y: clientY - rect.top };
    const ll = this.map.unproject([pt.x, pt.y]);
    return { raw: [ll.lng, ll.lat], pt };
  }

  /**
   * Mouse: the press is taken from the map (so it does not pan) when it starts a frontage or sets one; a
   * press away from any road at the first step is left to the map, and only a click there says "Start on a
   * road edge". Touch and pen: a tap is a press; dragging still moves the map.
   */
  private installPointer(): void {
    const canvas = this.map.getCanvas();
    const onPointerDown = (e: PointerEvent) => {
      this.lastPointer = e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse';
      if (e.pointerType === 'mouse' || !this.active()) return;
      this.pointers++;
      this.tap = this.pointers === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    };
    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      this.pointers = Math.max(0, this.pointers - 1);
      const t = this.tap;
      if (!t || t.id !== e.pointerId || !this.active()) return;
      this.tap = null;
      if (e.type !== 'pointerup' || Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP_PX) return;
      const { raw, pt } = this.at(e.clientX, e.clientY);
      this.roadPress(raw, pt);
      // The plot was made: the click that follows this tap would land on a new handle under the finger.
      if (!this.active()) swallowNextClick();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!this.active() || e.button !== 0 || this.lastPointer !== 'mouse') return;
      const { raw } = this.at(e.clientX, e.clientY);
      const step = this.road.step;
      // At the first step, a press away from a road is the map's (a pan), unless it stays a click.
      const take = step !== 'start' || this.roadStart(raw) !== null;
      this.press = { x: e.clientX, y: e.clientY, from: step, moved: false };
      if (!take) {
        this.press = { ...this.press, from: 'start' };
        // Capture: the map stops its own presses' events from bubbling up to the window.
        window.addEventListener('mouseup', onFreeUp, { once: true, capture: true });
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      if (step === 'start') this.roadPress(raw, this.at(e.clientX, e.clientY).pt);
      window.addEventListener('mouseup', onMouseUp, { capture: true });
    };
    const onFreeUp = (e: MouseEvent) => {
      const p = this.press;
      this.press = null;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < CLICK_PX && this.active() && this.road.step === 'start') this.hint(HINT.noRoad, true);
    };
    const onMouseUp = (e: MouseEvent) => {
      window.removeEventListener('mouseup', onMouseUp, { capture: true });
      const p = this.press;
      this.press = null;
      if (!p || !this.active()) return;
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y) >= CLICK_PX;
      // The click that started the frontage: wait for the next press. A drag from the start sets the end.
      if (p.from === 'start' && !moved) return;
      const { raw, pt } = this.at(e.clientX, e.clientY);
      this.roadPress(raw, pt);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!this.active() || this.lastPointer !== 'mouse') return;
      // The canvas container has no size of its own: measure the canvas.
      const rect = canvas.getBoundingClientRect();
      if (!this.press && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) return;
      if (!this.press && e.target !== canvas) return;
      const { raw, pt } = this.at(e.clientX, e.clientY);
      this.roadMove(raw, pt);
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove, { capture: true });
    this.off.push(() => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove, { capture: true });
      window.removeEventListener('mouseup', onMouseUp, { capture: true });
      window.removeEventListener('mouseup', onFreeUp, { capture: true });
    });
  }
}

/** Drops the one click the browser sends after a tap, if it comes within half a second. */
function swallowNextClick(): void {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 500);
}

function mid(a: LngLat, b: LngLat): LngLat {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

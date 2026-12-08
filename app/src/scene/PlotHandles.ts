// Corner and edge-midpoint handles for drawing the plot, as DOM markers over the map:
// 44 px touch targets, mouse, touch and pen through pointer events, and keyboard
// (arrows nudge 0.5 m, Shift for 5 m; Delete removes; Enter selects, or closes on the first corner).
// Dragging passes the raw pointer position and whether Alt is held; the caller snaps it. An edge's middle
// dot adds a corner when pressed, or when dragged adds one and drags it.
//
// While corners are being placed, a placed corner is shown but takes no press (handlePick.ts): a tap near
// it reaches the map and places a corner. Only the first corner takes presses, from three corners on, to
// close the outline. On a finished plot, a press where two handles' areas overlap goes to the nearer centre.
//
// A dragged handle follows the pointer on every move; the store, the edges and the engine request run at
// most once per animation frame, and the release position is always applied.

import { Marker, type Map as MlMap } from 'maplibre-gl';
import type { Corner, LngLat } from '../types';
import { makeProjection } from '../data/geo';
import { cornerTakesPress, nearestHandle, type HandleSpot } from './handlePick';

export interface HandleCallbacks {
  beginDrag(id: string): void;
  /** `at` is the raw pointer position; `alt` is true while Alt is held (snapping off). */
  drag(id: string, at: LngLat, alt: boolean): void;
  endDrag(id: string): void;
  /** Adds a corner on the edge starting at `afterId` and starts dragging it; returns its id. */
  beginInsertDrag(afterId: string, at: LngLat): string;
  /** A press without a drag, or Enter. */
  activate(id: string): void;
  remove(id: string): void;
  nudge(id: string, at: LngLat): void;
  /** Insert a corner on the edge starting at `afterId`. */
  insert(afterId: string, at: LngLat): void;
}

export interface HandleView {
  corners: Corner[];
  closed: boolean;
  selected: string | null;
  /** Edge kind per start corner id, for the midpoint handles' colour. */
  kinds: Record<string, string>;
  /** True while drawing an open outline with 3 or more corners: the first corner closes it. */
  canClose: boolean;
}

interface Handle {
  marker: Marker;
  el: HTMLButtonElement;
  /** Where the marker was last put, so an unchanged handle is not moved again. */
  at: LngLat | null;
  /** Starts a press on this handle (pointer capture and all). */
  begin(e: PointerEvent): void;
}

const DRAG_THRESHOLD_PX = 4;

function stopMapGestures(el: HTMLElement): void {
  for (const type of ['mousedown', 'touchstart', 'click', 'dblclick'] as const) {
    el.addEventListener(type, (e) => e.stopPropagation(), { passive: type !== 'mousedown' });
  }
}

export class PlotHandles {
  private readonly corners = new Map<string, Handle>();
  private readonly mids = new Map<string, Handle>();
  private view: HandleView = { corners: [], closed: false, selected: null, kinds: {}, canClose: false };

  private readonly map: MlMap;
  private readonly cb: HandleCallbacks;

  constructor(map: MlMap, cb: HandleCallbacks) {
    this.map = map;
    this.cb = cb;
  }

  update(view: HandleView): void {
    this.view = view;
    const n = view.corners.length;
    const drawing = !view.closed;
    const seen = new Set<string>();
    view.corners.forEach((c, i) => {
      seen.add(c.id);
      const h = this.corners.get(c.id) ?? this.makeCorner(c.id);
      this.place(h, c.at);
      const closes = view.canClose && i === 0;
      h.el.classList.toggle('is-selected', view.selected === c.id);
      h.el.classList.toggle('is-closer', closes);
      // A placed corner takes no press while drawing, so a tap near it places the next corner.
      h.el.classList.toggle('is-inert', !cornerTakesPress(i, drawing, n));
      h.el.setAttribute('aria-label', closes ? 'First corner. Press to close the outline' : `Corner ${i + 1} of ${n}`);
      h.el.setAttribute('aria-pressed', String(view.selected === c.id));
    });
    for (const [id, h] of this.corners) {
      if (!seen.has(id)) {
        h.marker.remove();
        this.corners.delete(id);
      }
    }

    const midSeen = new Set<string>();
    if (view.closed) {
      view.corners.forEach((c, i) => {
        const next = view.corners[(i + 1) % n];
        midSeen.add(c.id);
        const h = this.mids.get(c.id) ?? this.makeMid(c.id);
        this.place(h, [(c.at[0] + next.at[0]) / 2, (c.at[1] + next.at[1]) / 2]);
        const kind = view.kinds[c.id] ?? 'neighbour';
        if (h.el.dataset.kind !== kind) h.el.dataset.kind = kind;
        h.el.setAttribute('aria-label', `Add a corner on edge ${i + 1}`);
      });
    }
    for (const [id, h] of this.mids) {
      if (!midSeen.has(id)) {
        h.marker.remove();
        this.mids.delete(id);
      }
    }
  }

  destroy(): void {
    for (const h of [...this.corners.values(), ...this.mids.values()]) h.marker.remove();
    this.corners.clear();
    this.mids.clear();
  }

  /** Moves a marker, only when its position changed (most handles stay put during a drag). */
  private place(h: Handle, at: LngLat): void {
    if (h.at && h.at[0] === at[0] && h.at[1] === at[1]) return;
    h.at = at;
    h.marker.setLngLat(at);
  }

  private pointAt(e: PointerEvent): { x: number; y: number } {
    const rect = this.map.getCanvasContainer().getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private lngLatAt(e: PointerEvent): LngLat {
    const { x, y } = this.pointAt(e);
    const p = this.map.unproject([x, y]);
    return [p.lng, p.lat];
  }

  /**
   * The handle a press on `own` belongs to. On a finished plot, where 44 px areas overlap, the handle with
   * the nearer centre; while drawing, the one pressed (only the first corner takes presses then).
   */
  private route(e: PointerEvent, own: Handle): void {
    if (!this.view.closed) {
      own.begin(e);
      return;
    }
    const { x, y } = this.pointAt(e);
    const spots: HandleSpot<Handle>[] = [];
    for (const h of [...this.corners.values(), ...this.mids.values()]) {
      if (!h.at) continue;
      const p = this.map.project(h.at);
      spots.push({ key: h, x: p.x, y: p.y });
    }
    (nearestHandle(x, y, spots) ?? own).begin(e);
  }

  private makeCorner(id: string): Handle {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'map-handle is-corner';
    el.innerHTML = '<span aria-hidden="true"></span>';
    stopMapGestures(el);

    let start: { x: number; y: number } | null = null;
    let dragging = false;
    let frame = 0;
    let pending: LngLat | null = null;
    let alt = false;
    const flush = () => {
      frame = 0;
      if (pending) this.cb.drag(id, pending, alt);
      pending = null;
    };

    const begin = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragging = false;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      this.route(e, h);
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD_PX) return;
      if (!dragging) {
        dragging = true;
        this.cb.beginDrag(id);
      }
      pending = this.lngLatAt(e);
      alt = e.altKey;
      // The handle itself follows the pointer on every move; the rest waits for the next frame.
      h.at = pending;
      marker.setLngLat(pending);
      if (!frame) frame = requestAnimationFrame(flush);
    });
    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!start) return;
      start = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (dragging) {
        if (frame) cancelAnimationFrame(frame);
        // The release position is the last one: always applied.
        if (!cancelled) {
          pending = this.lngLatAt(e);
          alt = e.altKey;
        }
        flush();
        this.cb.endDrag(id);
      } else if (!cancelled) {
        this.cb.activate(id);
      }
      dragging = false;
    };
    el.addEventListener('pointerup', (e) => finish(e, false));
    el.addEventListener('pointercancel', (e) => finish(e, true));
    el.addEventListener('keydown', (e) => this.onKey(e, id));

    const marker = new Marker({ element: el, anchor: 'center' }).setLngLat([0, 0]).addTo(this.map);
    const h: Handle = { marker, el, at: null, begin };
    this.corners.set(id, h);
    return h;
  }

  private onKey(e: KeyboardEvent, id: string): void {
    const corner = this.view.corners.find((c) => c.id === id);
    if (!corner) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.cb.activate(id);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      this.cb.remove(id);
      return;
    }
    const step = e.shiftKey ? 5 : 0.5;
    const move: Record<string, [number, number]> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    const d = move[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const proj = makeProjection(corner.at);
    this.cb.nudge(id, proj.toLngLat(d));
  }

  private makeMid(id: string): Handle {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'map-handle is-mid';
    el.innerHTML = '<span aria-hidden="true"></span>';
    stopMapGestures(el);
    let start: { x: number; y: number } | null = null;
    let dragId: string | null = null;
    let frame = 0;
    let pending: LngLat | null = null;
    let alt = false;
    const flush = () => {
      frame = 0;
      if (pending && dragId) this.cb.drag(dragId, pending, alt);
      pending = null;
    };
    const begin = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragId = null;
    };
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.route(e, h);
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!dragId && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD_PX) return;
      if (!dragId) {
        const ll = marker.getLngLat();
        dragId = this.cb.beginInsertDrag(id, [ll.lng, ll.lat]);
      }
      pending = this.lngLatAt(e);
      alt = e.altKey;
      // The new corner's own handle follows the pointer on every move.
      const moving = this.corners.get(dragId);
      if (moving) {
        moving.at = pending;
        moving.marker.setLngLat(pending);
      }
      if (!frame) frame = requestAnimationFrame(flush);
    });
    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!start) return;
      start = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (dragId) {
        if (frame) cancelAnimationFrame(frame);
        if (!cancelled) {
          pending = this.lngLatAt(e);
          alt = e.altKey;
        }
        flush();
        this.cb.endDrag(dragId);
        dragId = null;
      } else if (!cancelled) {
        // A press without a drag adds a corner at the middle. Done here, not on click: a press routed here
        // from an overlapping handle gets no click of its own.
        const ll = marker.getLngLat();
        this.cb.insert(id, [ll.lng, ll.lat]);
      }
    };
    el.addEventListener('pointerup', (e) => finish(e, false));
    el.addEventListener('pointercancel', (e) => finish(e, true));
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      // A pointer press added its corner on release; Enter or Space on the focused dot (a click with no
      // pointer, detail 0) adds one here.
      if (e.detail !== 0) return;
      const ll = marker.getLngLat();
      this.cb.insert(id, [ll.lng, ll.lat]);
    });
    const marker = new Marker({ element: el, anchor: 'center' }).setLngLat([0, 0]).addTo(this.map);
    const h: Handle = { marker, el, at: null, begin };
    this.mids.set(id, h);
    return h;
  }
}

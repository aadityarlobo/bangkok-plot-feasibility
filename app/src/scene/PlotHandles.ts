// Corner and edge-midpoint handles for drawing the plot, as DOM markers over the map:
// 44 px touch targets, mouse, touch and pen through pointer events, and keyboard
// (arrows nudge 0.5 m, Shift for 5 m; Delete removes; Enter selects, or closes on the first corner).
// Dragging passes the raw pointer position and whether Alt is held; the caller snaps it. An edge's middle
// dot adds a corner when pressed, or when dragged adds one and drags it.

import { Marker, type Map as MlMap } from 'maplibre-gl';
import type { Corner, LngLat } from '../types';
import { makeProjection } from '../data/geo';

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

const DRAG_THRESHOLD_PX = 4;

function stopMapGestures(el: HTMLElement): void {
  for (const type of ['mousedown', 'touchstart', 'click', 'dblclick'] as const) {
    el.addEventListener(type, (e) => e.stopPropagation(), { passive: type !== 'mousedown' });
  }
}

export class PlotHandles {
  private readonly corners = new Map<string, { marker: Marker; el: HTMLButtonElement }>();
  private readonly mids = new Map<string, { marker: Marker; el: HTMLButtonElement }>();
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
    const seen = new Set<string>();
    view.corners.forEach((c, i) => {
      seen.add(c.id);
      const h = this.corners.get(c.id) ?? this.makeCorner(c.id);
      h.marker.setLngLat(c.at);
      const closes = view.canClose && i === 0;
      h.el.classList.toggle('is-selected', view.selected === c.id);
      h.el.classList.toggle('is-closer', closes);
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
        h.marker.setLngLat([(c.at[0] + next.at[0]) / 2, (c.at[1] + next.at[1]) / 2]);
        h.el.dataset.kind = view.kinds[c.id] ?? 'neighbour';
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

  private lngLatAt(e: PointerEvent): LngLat {
    const rect = this.map.getCanvasContainer().getBoundingClientRect();
    const p = this.map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
    return [p.lng, p.lat];
  }

  private makeCorner(id: string): { marker: Marker; el: HTMLButtonElement } {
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

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragging = false;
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
      if (!frame) frame = requestAnimationFrame(flush);
    });
    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!start) return;
      start = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (dragging) {
        if (frame) cancelAnimationFrame(frame);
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
    const h = { marker, el };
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

  private makeMid(id: string): { marker: Marker; el: HTMLButtonElement } {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'map-handle is-mid';
    el.innerHTML = '<span aria-hidden="true"></span>';
    stopMapGestures(el);
    let start: { x: number; y: number } | null = null;
    let dragId: string | null = null;
    let dragged = false;
    let frame = 0;
    let pending: LngLat | null = null;
    let alt = false;
    const flush = () => {
      frame = 0;
      if (pending && dragId) this.cb.drag(dragId, pending, alt);
      pending = null;
    };
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragId = null;
      dragged = false;
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!dragId && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD_PX) return;
      if (!dragId) {
        const ll = marker.getLngLat();
        dragId = this.cb.beginInsertDrag(id, [ll.lng, ll.lat]);
        dragged = true;
      }
      pending = this.lngLatAt(e);
      alt = e.altKey;
      if (!frame) frame = requestAnimationFrame(flush);
    });
    const finish = (e: PointerEvent) => {
      if (!start) return;
      start = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (dragId) {
        if (frame) cancelAnimationFrame(frame);
        flush();
        this.cb.endDrag(dragId);
        dragId = null;
      }
    };
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      // A drag already added its corner; a plain press or Enter adds one at the middle.
      if (dragged) {
        dragged = false;
        return;
      }
      const ll = marker.getLngLat();
      this.cb.insert(id, [ll.lng, ll.lat]);
    });
    const marker = new Marker({ element: el, anchor: 'center' }).setLngLat([0, 0]).addTo(this.map);
    const h = { marker, el };
    this.mids.set(id, h);
    return h;
  }
}

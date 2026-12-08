// The full-bleed map. Bridges the store to the MapController, the plot handles and the drawing tools; the
// plot is pushed to the map straight from store subscriptions, not through React renders, so dragging
// stays at frame rate. The snapping index is built once, after the site data arrives.

import { useEffect, useRef, useState } from 'react';
import type { MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Corner, LngLat } from '../types';
import type { SiteBundle } from '../data/load';
import { buildSnapIndex, type SnapIndex, type SnapResult } from '../snap/snap';
import { bboxCentre, lngLatArea, makeProjection, ringSelfCrosses } from '../data/geo';
import { resolveEdges } from '../data/resolve';
import { edgesFor } from '../state/edgeCache';
import { MERGE_DISTANCE_M } from '../state/plotEdits';
import { useDrawFlow } from '../state/drawFlow';
import { usePending } from '../state/pending';
import { useCaseStore, type CaseState } from '../state/store';
import { DRAW_MIN_ZOOM, DRAW_ZOOM, useViewStore } from '../state/view';
import { inZone } from '../state/drawCheck';
import type { Theme } from '../state/theme';
import { bearingFromRoad } from './geometry';
import { buildingsOnPlot, crossingBuildings } from './ghosts';
import { MapController, type Padding } from './MapController';
import { PLOT_LAYER, type PlotView } from './plotLayers';
import { PlotHandles } from './PlotHandles';
import { DrawTools, metresPerPixel, type DrawPreview } from './DrawTools';
import { fourthCorner, handlesSmall, pickDraftSnap } from './cornerSnap';
import { placeAction } from './handlePick';
import { DeedPlacer } from '../deed/DeedPlacer';
import { COVER_FADE_MS, whenFirstFrame } from './firstFrame';
import { MapCover } from './MapCover';

/** How long a refused corner's hint stays, ms. */
const PLACE_HINT_MS = 2500;
const PLACE_HINT = 'A corner is already there. Place the next one a little further away.';

interface Props {
  bundle: SiteBundle | null;
  theme: Theme;
  padding: Padding;
  onController(c: MapController | null): void;
}

/** Centre of the zone's largest polygon's bounding box. */
function zoneCentre(polygons: readonly (readonly LngLat[][])[]): LngLat {
  const largest = [...polygons].sort((a, b) => b[0].length - a[0].length)[0];
  return largest ? bboxCentre(largest[0]) : [100.5715, 13.7365];
}

function crosses(ring: readonly LngLat[]): boolean {
  if (ring.length < 4) return false;
  const proj = makeProjection(bboxCentre(ring));
  return ringSelfCrosses(ring.map(proj.toXY));
}

function plotView(s: CaseState, pointer: LngLat | null, preview: DrawPreview | null): PlotView {
  if (s.drawing && preview && s.drawWay !== 'corners') {
    const pts = preview.points;
    if (preview.roadEdge) {
      // The road plot being pulled: its frontage in the road colour, the rest as neighbour edges.
      const edges =
        pts.length === 2
          ? [{ id: 'preview-0', from: pts[0], to: pts[1], kind: 'road' as const }]
          : pts.map((p, i) => ({ id: `preview-${i}`, from: p, to: pts[(i + 1) % pts.length], kind: i === 0 ? ('road' as const) : ('neighbour' as const) }));
      return { ring: pts.length >= 3 ? pts : [], edges, draft: [], selectedEdge: null, invalid: false };
    }
    return { ring: [], edges: [], draft: [...pts, pts[0]], selectedEdge: null, invalid: false };
  }
  const ring = s.inputs.plot.map((c) => c.at);
  const details = s.site ? edgesFor(s.inputs, s.site) : [];
  const draft = s.drawing ? s.draft.map((c) => c.at) : [];
  return {
    ring,
    edges: details.map((d, i) => ({ id: d.cornerId, from: ring[i], to: ring[(i + 1) % ring.length], kind: d.kind })),
    draft: s.drawing && pointer && draft.length ? [...draft, pointer] : draft,
    selectedEdge: s.selectedEdge,
    invalid: crosses(s.drawing ? draft : ring),
  };
}

function isRoadKind(r: SnapResult): boolean {
  return r.kind === 'road-edge' || r.kind === 'road-line';
}

export function MapView({ bundle, theme, padding, onController }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const controller = useRef<MapController | null>(null);
  const firstTheme = useRef(theme);
  const firstSetup = useRef({ bundle, padding, onController });
  const dimension = useCaseStore((s) => s.dimension);
  const bundleRef = useRef(bundle);
  const snapIndex = useRef<SnapIndex | null>(null);
  /** Until the map's first frame a cover in the ground colour shows, then fades and goes. */
  const [cover, setCover] = useState<'shown' | 'fading' | 'gone'>('shown');

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ctl = new MapController(el, firstTheme.current);
    const setup = firstSetup.current;
    if (setup.bundle) ctl.setSite(setup.bundle);
    ctl.setPadding(setup.padding);
    controller.current = ctl;
    const { map } = ctl;
    let coverTimer: number | undefined;
    const offFirstFrame = whenFirstFrame(map, () => {
      usePending.getState().setReady('map');
      setCover('fading');
      coverTimer = window.setTimeout(() => setCover('gone'), COVER_FADE_MS);
    });
    const store = useCaseStore.getState;
    let pointer: LngLat | null = null;
    let preview: DrawPreview | null = null;

    /** The snapping index, built on first use if the idle build has not run yet. */
    const getIndex = (): SnapIndex | null => {
      const b = bundleRef.current;
      if (!snapIndex.current && b) snapIndex.current = buildSnapIndex(b.site, b.roadAreas);
      return snapIndex.current;
    };
    const tools = new DrawTools(map, getIndex, (p) => {
      preview = p;
      ctl.setPlot(plotView(store(), pointer, preview));
    });
    // Placing a plot read from a deed: it shares the drawing tools' preview.
    const placer = new DeedPlacer(map, getIndex, (p) => {
      preview = p;
      ctl.setPlot(plotView(store(), pointer, preview));
    });
    placer.freeCentre = () => ctl.freeCentre();
    // For the headless checks only: the drawing tools (pointer-move timing) and the plot as the app reads it.
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, unknown>;
      w.__draw = tools;
      w.__deed = placer;
      w.__plot = () => {
        const s = store();
        const ring = s.inputs.plot.map((c) => c.at);
        return {
          ring,
          area: ring.length >= 3 ? lngLatArea(ring) : null,
          shape: s.shape?.kind ?? null,
          deed: s.deedArea,
          drawing: s.drawing,
          way: s.drawWay,
          edges: s.site ? resolveEdges(s.inputs, s.site).map((d) => ({ kind: d.kind, road: d.road?.name ?? null, roadKey: d.roadKey, width: d.width, length: d.length })) : [],
        };
      };
    }

    const screenOf = (at: LngLat) => {
      const p = map.project(at);
      return { x: p.x, y: p.y };
    };
    /** Snaps a dragged corner (raw pointer position); the snapped point is never fed back in as the next raw point. */
    const snapDragged = (id: string, raw: LngLat, alt: boolean): LngLat => {
      const s = store();
      const corners: Corner[] = s.drawing ? s.draft : s.inputs.plot;
      const i = corners.findIndex((c) => c.id === id);
      if (i < 0) return raw;
      const hit = tools.snapCorner(raw, { ring: corners.map((c) => c.at), movingIndex: i, closed: !s.drawing }, alt);
      tools.showSnap(hit ? hit.at : null, hit ? hit.label : null, hit ? screenOf(raw) : null, hit && isRoadKind(hit) ? 'road' : 'other');
      return hit ? hit.at : raw;
    };

    const handles = new PlotHandles(map, {
      beginDrag: (id) => store().beginDrag(id),
      drag: (id, raw, alt) => {
        const t0 = performance.now();
        store().dragCorner(id, snapDragged(id, raw, alt));
        tools.lastMoveMs = performance.now() - t0;
        // For the headless checks only: each drag step's cost, the store and its subscribers and React's render
        // (which runs in a microtask queued during the store update, so before these).
        if (import.meta.env.DEV || import.meta.env.VITE_SCENE_PROBE) {
          queueMicrotask(() => queueMicrotask(() => ((window as unknown as { __dragMs?: number[] }).__dragMs ??= []).push(performance.now() - t0)));
        }
      },
      endDrag: (id) => {
        tools.hideSnap();
        store().endDrag(id);
      },
      beginInsertDrag: (afterId, at) => store().beginInsertDrag(afterId, at),
      activate: (id) => {
        const s = store();
        if (s.drawing && s.draft.length >= 3 && s.draft[0].id === id) s.finishDrawing();
        else s.selectCorner(s.selectedCorner === id ? null : id);
      },
      remove: (id) => store().removeCorner(id),
      nudge: (id, at) => store().nudgeCorner(id, at),
      insert: (afterId, at) => store().insertCorner(afterId, at),
    });

    const draw = () => {
      const s = store();
      ctl.setPlot(plotView(s, pointer, preview));
      const corners = s.drawing ? s.draft : s.inputs.plot;
      const details = s.site && !s.drawing ? edgesFor(s.inputs, s.site) : [];
      handles.update({
        corners,
        closed: !s.drawing && corners.length >= 3,
        selected: s.selectedCorner,
        kinds: Object.fromEntries(details.map((d) => [d.cornerId, d.kind])),
        canClose: s.drawing && s.draft.length >= 3,
      });
    };

    const orbitTarget = (s: CaseState) => {
      const ring = s.inputs.plot.map((c) => c.at);
      ctl.setOrbitTarget(ring.length >= 3 ? bboxCentre(ring) : null);
    };
    ctl.onOrbit = () => {
      if (!useViewStore.getState().orbitUsed) useViewStore.getState().setOrbitUsed();
    };
    let hintTimer = 0;
    /** A short line in the draw bar, cleared after a moment. */
    const placeHint = (text: string | null) => {
      window.clearTimeout(hintTimer);
      useDrawFlow.setState({ hint: text, problem: false });
      if (text) hintTimer = window.setTimeout(() => useDrawFlow.setState({ hint: null }), PLACE_HINT_MS);
    };

    const ghosts = (s: CaseState) => {
      orbitTarget(s);
      if (!s.site) return;
      const ring = s.inputs.plot.map((c) => c.at);
      const cleared = buildingsOnPlot(s.site, ring);
      ctl.setGhosts(
        cleared,
        crossingBuildings(s.site, ring, cleared).map((b) => b.id),
      );
    };

    const unsubscribe = useCaseStore.subscribe((s, prev) => {
      if (s.draft !== prev.draft) tools.setSuggest(s.drawing && s.drawWay === 'corners' ? fourthCorner(s.draft.map((c) => c.at)) : null);
      if (
        s.inputs !== prev.inputs ||
        s.draft !== prev.draft ||
        s.drawing !== prev.drawing ||
        s.selectedEdge !== prev.selectedEdge ||
        s.selectedCorner !== prev.selectedCorner ||
        s.site !== prev.site
      ) {
        draw();
      }
      // Ghosting re-filters 10,000 buildings, so it waits for the drag to end.
      if (!s.dragging && (s.inputs.plot !== prev.inputs.plot || s.dragging !== prev.dragging || s.site !== prev.site)) ghosts(s);
      const fit = s.fitRequest !== prev.fitRequest && s.inputs.plot.length >= 3;
      if (s.drawing !== prev.drawing || s.drawWay !== prev.drawWay) {
        // A new way, or the end of drawing: nothing half-pulled stays on the map.
        tools.resetRoad();
        tools.hideSnap();
        tools.setSuggest(null);
        placer.reset();
        // Corner by corner, a double press closes the outline instead of zooming.
        if (s.drawing && s.drawWay === 'corners') map.doubleClickZoom.disable();
        else map.doubleClickZoom.enable();
        if (preview) {
          preview = null;
          draw();
        }
      }
      if (s.drawing !== prev.drawing) {
        // Drawing looks straight down on flat buildings. Corners are placed at street level: drawing from a
        // zoomed-out map first flies in. Cancel puts the camera back; Finish frames the plot below.
        if (s.drawing) {
          const c = map.getCenter();
          const here: LngLat = [c.lng, c.lat];
          const fly = map.getZoom() < DRAW_MIN_ZOOM && s.site ? (inZone(here, s.site.zone) ? here : zoneCentre(s.site.zone.polygons)) : undefined;
          ctl.setDrawMode(true, fly ? { streetAt: fly, zoom: DRAW_ZOOM } : {});
        } else ctl.setDrawMode(false, { restore: !fit });
        map.getCanvas().style.cursor = s.drawing ? 'crosshair' : '';
        if (s.drawing) map.doubleClickZoom.disable();
        else map.doubleClickZoom.enable();
      }
      if (s.drawing && s.drawWay === 'deed' && (!prev.drawing || prev.drawWay !== 'deed')) {
        // The deed plot shows at once, in the middle of the open map, so a phone can see it before the tap.
        const c = ctl.freeCentre();
        const ll = map.unproject([c.x, c.y]);
        placer.move([ll.lng, ll.lat]);
      }
      if (fit) {
        // Look at the plot from across its road, unless another side has fewer and lower buildings in front.
        const ring = s.inputs.plot.map((c) => c.at);
        const roads = s.site ? edgesFor(s.inputs, s.site).flatMap((d, i) => (d.kind === 'road' ? [i] : [])) : [];
        ctl.fitPlot(ring, bearingFromRoad(ring, roads));
      }
    });

    /** Places a corner at `raw` (snapped unless Alt or the Snap switch says no); the first corner closes the outline. */
    const placeCorner = (raw: LngLat, alt: boolean, touch: boolean) => {
      const s = store();
      if (map.getZoom() < DRAW_MIN_ZOOM) return;
      const ring = s.draft.map((c) => c.at);
      const hit = tools.snapCorner(raw, { ring }, alt);
      const pick = pickDraftSnap(raw, ring, hit, metresPerPixel(map), alt || !s.snapOn, !!hit && isRoadKind(hit));
      if (pick.kind === 'close' || (hit && hit.kind === 'plot-corner' && ring.length >= 3 && hit.at[0] === ring[0][0] && hit.at[1] === ring[0][1])) {
        s.finishDrawing();
        return;
      }
      // A press on (or snapped onto) a placed corner adds nothing and never closes the outline early.
      const action = placeAction(pick.at, ring, MERGE_DISTANCE_M);
      if (action !== 'add') {
        if (action === 'close') s.finishDrawing();
        else placeHint(PLACE_HINT);
        return;
      }
      placeHint(null);
      s.addCorner(pick.at);
      if (pick.kind !== 'free' && touch) tools.flashSnap(pick.at, pick.label, pick.road ? 'road' : 'other');
    };

    const onClick = (e: MapMouseEvent) => {
      const s = store();
      if (s.drawing) {
        const raw: LngLat = [e.lngLat.lng, e.lngLat.lat];
        const touch = typeof TouchEvent !== 'undefined' && e.originalEvent instanceof TouchEvent;
        if (s.drawWay === 'corners') placeCorner(raw, e.originalEvent.altKey, touch || (e.originalEvent as PointerEvent).pointerType === 'touch');
        else if (s.drawWay === 'building') tools.buildingPress(raw);
        else if (s.drawWay === 'deed') placer.press(raw);
        // "From the road" reads the pointer itself (DrawTools), so a drag along the road does not pan the map.
        return;
      }
      const hit = map.getLayer(PLOT_LAYER.hit) ? map.queryRenderedFeatures(e.point, { layers: [PLOT_LAYER.hit] })[0] : undefined;
      const id = hit?.properties?.id;
      s.selectEdge(typeof id === 'string' ? id : null);
    };
    const onMove = (e: MapMouseEvent) => {
      const s = store();
      if (s.drawing) {
        const t0 = performance.now();
        const raw: LngLat = [e.lngLat.lng, e.lngLat.lat];
        if (s.drawWay === 'corners') {
          const ring = s.draft.map((c) => c.at);
          const alt = e.originalEvent.altKey;
          const near = map.getZoom() >= DRAW_MIN_ZOOM;
          const hit = near ? tools.snapCorner(raw, { ring }, alt) : null;
          // Always say in words what the pointer snaps to, a free point included.
          const pick = near ? pickDraftSnap(raw, ring, hit, metresPerPixel(map), alt || !s.snapOn, !!hit && isRoadKind(hit)) : null;
          pointer = pick ? pick.at : raw;
          tools.setSuggest(near ? fourthCorner(ring) : null);
          tools.showSnap(pick && pick.kind !== 'free' ? pick.at : null, pick ? pick.label : null, pick ? { x: e.point.x, y: e.point.y } : null, pick?.road ? 'road' : 'other');
          ctl.setPlot(plotView(s, pointer, preview));
          tools.lastMoveMs = performance.now() - t0;
        } else if (s.drawWay === 'building') tools.buildingMove(raw);
        else if (s.drawWay === 'deed') placer.hover(raw);
      } else if (map.getLayer(PLOT_LAYER.hit)) {
        const over = map.queryRenderedFeatures(e.point, { layers: [PLOT_LAYER.hit] }).length > 0;
        map.getCanvas().style.cursor = over ? 'pointer' : '';
      }
    };
    const onOut = () => {
      pointer = null;
      const s = store();
      if (s.drawing && s.drawWay === 'corners') {
        tools.hideSnap();
        ctl.setPlot(plotView(s, null, preview));
      }
    };

    // Keyboard: with the map focused while drawing, Space (and Enter, except to close a corner outline)
    // presses at the cross in the middle of the open map; the arrow keys move the map under it.
    const container = map.getCanvasContainer();
    const crossPoint = () => {
      const c = ctl.freeCentre();
      const ll = map.unproject([c.x, c.y]);
      return { raw: [ll.lng, ll.lat] as LngLat, pt: c };
    };
    // Shown only for keyboard focus (focus-visible), never after a mouse press on the map.
    const keyFocus = () => document.activeElement === map.getCanvas() && map.getCanvas().matches(':focus-visible');
    const showCross = () => tools.setCross(store().drawing && keyFocus() ? ctl.freeCentre() : null);
    const onKey = (e: KeyboardEvent) => {
      const s = store();
      if (!s.drawing || e.target !== map.getCanvas()) return;
      const space = e.key === ' ';
      const enter = e.key === 'Enter';
      if (!space && !enter) return;
      if (enter && s.drawWay === 'corners') {
        // Enter closes an outline of three or more corners.
        if (s.draft.length >= 3) {
          e.preventDefault();
          e.stopPropagation();
          s.finishDrawing();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const { raw, pt } = crossPoint();
      if (s.drawWay === 'corners') placeCorner(raw, false, true);
      else if (s.drawWay === 'building') tools.buildingPress(raw);
      else if (s.drawWay === 'deed') placer.press(raw);
      else tools.roadPress(raw, pt);
    };
    const onKeyMove = () => {
      showCross();
      const s = store();
      if (!s.drawing || !keyFocus()) return;
      const { raw, pt } = crossPoint();
      if (s.drawWay === 'road') tools.roadMove(raw, pt);
      else if (s.drawWay === 'building') tools.buildingMove(raw);
      else if (s.drawWay === 'deed') placer.move(raw);
    };
    container.addEventListener('keydown', onKey, { capture: true });
    map.getCanvas().addEventListener('focus', showCross);
    map.getCanvas().addEventListener('blur', showCross);
    map.on('moveend', onKeyMove);
    const unsubCross = useCaseStore.subscribe((s, prev) => {
      if (s.drawing !== prev.drawing) showCross();
    });
    const onZoom = () => {
      const z = Math.round(map.getZoom() * 10) / 10;
      if (z !== useViewStore.getState().zoom) useViewStore.getState().setZoom(z);
    };
    map.on('zoom', onZoom);
    // A plot small on screen gets smaller handles, so they do not cover its building.
    const onHandleSize = () => {
      const ring = store().inputs.plot;
      let small = false;
      if (ring.length >= 3) {
        const pts = ring.map((c) => map.project(c.at));
        const w = Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
        const h = Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y));
        small = handlesSmall(w, h);
      }
      map.getContainer().classList.toggle('plot-small', small);
    };
    map.on('moveend', onHandleSize);
    const unsubSize = useCaseStore.subscribe((s, prev) => {
      if (s.inputs.plot !== prev.inputs.plot) onHandleSize();
    });
    onZoom();
    const onDouble = (e: MapMouseEvent) => {
      const s = store();
      if (!s.drawing || s.drawWay !== 'corners') return;
      e.preventDefault();
      // The first press of the two placed the last corner.
      if (s.draft.length >= 3) s.finishDrawing();
    };
    map.on('click', onClick);
    map.on('dblclick', onDouble);
    map.on('mousemove', onMove);
    map.on('mouseout', onOut);

    draw();
    ghosts(store());
    setup.onController(ctl);
    return () => {
      setup.onController(null);
      offFirstFrame();
      window.clearTimeout(coverTimer);
      unsubscribe();
      unsubCross();
      map.off('dblclick', onDouble);
      map.off('moveend', onHandleSize);
      unsubSize();
      container.removeEventListener('keydown', onKey, { capture: true });
      map.off('moveend', onKeyMove);
      window.clearTimeout(hintTimer);
      tools.destroy();
      placer.destroy();
      handles.destroy();
      ctl.destroy();
      controller.current = null;
    };
    // The map is created once; later changes arrive through the effects below and the store.
  }, []);

  useEffect(() => controller.current?.setTheme(theme), [theme]);
  useEffect(() => {
    bundleRef.current = bundle;
    if (!bundle) return;
    controller.current?.setSite(bundle);
    // Build the snapping index once, when the browser is idle after the data arrives.
    if (snapIndex.current) return;
    const build = () => {
      if (!snapIndex.current && bundleRef.current === bundle) snapIndex.current = buildSnapIndex(bundle.site, bundle.roadAreas);
    };
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const handle = idle ? idle(build, { timeout: 2000 }) : window.setTimeout(build, 300);
    return () => {
      const cancel = (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback;
      if (idle && cancel) cancel(handle);
      else window.clearTimeout(handle);
    };
  }, [bundle]);
  useEffect(() => controller.current?.setPadding(padding), [padding]);
  useEffect(() => controller.current?.setDimension(dimension), [dimension]);

  return (
    <>
      <div ref={box} className="map" role="application" aria-label="3D map of the plot and its surroundings" />
      {cover === 'gone' ? null : <MapCover fading={cover === 'fading'} padding={padding} />}
    </>
  );
}

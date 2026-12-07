// The full-bleed map. Bridges the store to the MapController and the plot handles; the plot is
// pushed to the map straight from store subscriptions, not through React renders, so dragging
// stays at frame rate.

import { useEffect, useRef } from 'react';
import type { MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LngLat } from '../types';
import type { SiteBundle } from '../data/load';
import { bboxCentre, makeProjection, ringSelfCrosses } from '../data/geo';
import { resolveEdges } from '../data/resolve';
import { useCaseStore, type CaseState } from '../state/store';
import { DRAW_MIN_ZOOM, DRAW_ZOOM, useViewStore } from '../state/view';
import { inZone } from '../state/drawCheck';
import type { Theme } from '../state/theme';
import { bearingFromRoad } from './geometry';
import { buildingsOnPlot, crossingBuildings } from './ghosts';
import { MapController, type Padding } from './MapController';
import { PLOT_LAYER, type PlotView } from './plotLayers';
import { PlotHandles } from './PlotHandles';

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

function plotView(s: CaseState, pointer: LngLat | null): PlotView {
  const ring = s.inputs.plot.map((c) => c.at);
  const details = s.site ? resolveEdges(s.inputs, s.site) : [];
  const draft = s.drawing ? s.draft.map((c) => c.at) : [];
  return {
    ring,
    edges: details.map((d, i) => ({ id: d.cornerId, from: ring[i], to: ring[(i + 1) % ring.length], kind: d.kind })),
    draft: s.drawing && pointer && draft.length ? [...draft, pointer] : draft,
    selectedEdge: s.selectedEdge,
    invalid: crosses(s.drawing ? draft : ring),
  };
}

export function MapView({ bundle, theme, padding, onController }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const controller = useRef<MapController | null>(null);
  const firstTheme = useRef(theme);
  const firstSetup = useRef({ bundle, padding, onController });
  const dimension = useCaseStore((s) => s.dimension);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ctl = new MapController(el, firstTheme.current);
    const setup = firstSetup.current;
    if (setup.bundle) ctl.setSite(setup.bundle);
    ctl.setPadding(setup.padding);
    controller.current = ctl;
    const { map } = ctl;
    const store = useCaseStore.getState;
    let pointer: LngLat | null = null;

    const handles = new PlotHandles(map, {
      beginDrag: (id) => store().beginDrag(id),
      drag: (id, at) => store().dragCorner(id, at),
      endDrag: (id) => store().endDrag(id),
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
      ctl.setPlot(plotView(s, pointer));
      const corners = s.drawing ? s.draft : s.inputs.plot;
      const details = s.site && !s.drawing ? resolveEdges(s.inputs, s.site) : [];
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

    const ghosts = (s: CaseState) => {
      orbitTarget(s);
      if (!s.site) return;
      const ring = s.inputs.plot.map((c) => c.at);
      const cleared = buildingsOnPlot(s.site, ring);
      ctl.setGhosts(cleared, crossingBuildings(s.site, ring, cleared).map((b) => b.id));
    };

    const unsubscribe = useCaseStore.subscribe((s, prev) => {
      if (s.inputs !== prev.inputs || s.draft !== prev.draft || s.drawing !== prev.drawing || s.selectedEdge !== prev.selectedEdge || s.selectedCorner !== prev.selectedCorner || s.site !== prev.site) {
        draw();
      }
      // Ghosting re-filters 10,000 buildings, so it waits for the drag to end.
      if (!s.dragging && (s.inputs.plot !== prev.inputs.plot || s.dragging !== prev.dragging || s.site !== prev.site)) ghosts(s);
      const fit = s.fitRequest !== prev.fitRequest && s.inputs.plot.length >= 3;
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
      if (fit) {
        // Look at the plot from across its road, where nothing stands in front of the building.
        const ring = s.inputs.plot.map((c) => c.at);
        const roads = s.site ? resolveEdges(s.inputs, s.site).flatMap((d, i) => (d.kind === 'road' ? [i] : [])) : [];
        ctl.fitTo(ring, bearingFromRoad(ring, roads) ?? undefined);
      }
    });

    const onClick = (e: MapMouseEvent) => {
      const s = store();
      if (s.drawing) {
        if (map.getZoom() >= DRAW_MIN_ZOOM) s.addCorner([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      const hit = map.getLayer(PLOT_LAYER.hit) ? map.queryRenderedFeatures(e.point, { layers: [PLOT_LAYER.hit] })[0] : undefined;
      const id = hit?.properties?.id;
      s.selectEdge(typeof id === 'string' ? id : null);
    };
    const onMove = (e: MapMouseEvent) => {
      const s = store();
      if (s.drawing) {
        pointer = [e.lngLat.lng, e.lngLat.lat];
        ctl.setPlot(plotView(s, pointer));
      } else if (map.getLayer(PLOT_LAYER.hit)) {
        const over = map.queryRenderedFeatures(e.point, { layers: [PLOT_LAYER.hit] }).length > 0;
        map.getCanvas().style.cursor = over ? 'pointer' : '';
      }
    };
    const onOut = () => {
      pointer = null;
      if (store().drawing) ctl.setPlot(plotView(store(), null));
    };
    const onZoom = () => {
      const z = Math.round(map.getZoom() * 10) / 10;
      if (z !== useViewStore.getState().zoom) useViewStore.getState().setZoom(z);
    };
    map.on('zoom', onZoom);
    onZoom();
    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('mouseout', onOut);

    draw();
    ghosts(store());
    setup.onController(ctl);
    return () => {
      setup.onController(null);
      unsubscribe();
      handles.destroy();
      ctl.destroy();
      controller.current = null;
    };
    // The map is created once; later changes arrive through the effects below and the store.
  }, []);

  useEffect(() => controller.current?.setTheme(theme), [theme]);
  useEffect(() => {
    if (bundle) controller.current?.setSite(bundle);
  }, [bundle]);
  useEffect(() => controller.current?.setPadding(padding), [padding]);
  useEffect(() => controller.current?.setDimension(dimension), [dimension]);

  return <div ref={box} className="map" role="application" aria-label="3D map of the plot and its surroundings" />;
}

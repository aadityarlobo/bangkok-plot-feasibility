// Draws the results on the map: the allowed space of the chosen track, the ground plate, the floor area
// cap level, the selected (or pushed) design with its ground, and the selected rule family's attribution.
// Runs from store subscriptions, not React renders; a layer is rebuilt only when what it draws changed.

import { useEffect } from 'react';
import type { MapController } from '../scene/MapController';
import { capSolids, designSolids, envelopeSolids, groundSolids, highlightSolids, LAYER_OPACITY, plateSolids, RESULT_LAYERS, type ResultLayer } from '../scene/resultSolids';
import type { Solid } from '../scene/solidLayers';
import { shownDesign, useResultsStore } from '../state/results';
import { isMapFamily } from './view/model';

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function useResultsScene(controller: MapController | null): void {
  useEffect(() => {
    if (!controller) return;
    const memo = new Map<ResultLayer, { deps: unknown[]; solids: readonly Solid[] }>();
    const layer = (id: ResultLayer, deps: unknown[], build: () => Solid[]): readonly Solid[] => {
      const hit = memo.get(id);
      if (hit && sameDeps(hit.deps, deps)) return hit.solids;
      const solids = build();
      memo.set(id, { deps, solids });
      return solids;
    };

    const draw = () => {
      const s = useResultsStore.getState();
      const r = s.result;
      const track = r?.tracks?.[s.track] ?? null;
      const design = shownDesign(s);
      const space = s.mapShow !== 'design';
      const building = s.mapShow !== 'space';
      const family = s.family && isMapFamily(s.family) ? s.family : null;
      const attr = r?.attribution ?? null;
      const attrTrack = attr && r?.tracks ? r.tracks[attr.track] : null;
      const solids: Record<ResultLayer, readonly Solid[]> = {
        envelope: layer('envelope', [track, space], () => (space && track ? envelopeSolids(track) : [])),
        plate: layer('plate', [track, space], () => (space && track ? plateSolids(track) : [])),
        ground: layer('ground', [design, building, r?.input.plot], () => (building && design && r ? groundSolids(design, r.input.plot) : [])),
        design: layer('design', [design, building], () => (building && design ? designSolids(design) : [])),
        cap: layer('cap', [track, space], () => (space && track ? capSolids(track) : [])),
        highlight: layer('highlight', [family, attr, attrTrack], () => highlightSolids(family, attr, attrTrack, r ? r.input.floorHeight : 0)),
      };
      const batch: Record<string, { solids: readonly Solid[]; opacity: number }> = {};
      for (const id of RESULT_LAYERS) batch[id] = { solids: solids[id], opacity: LAYER_OPACITY[id] };
      controller.setSolidsBatch(batch);
    };

    draw();
    const off = useResultsStore.subscribe((s, prev) => {
      if (s.result !== prev.result || s.track !== prev.track || s.selected !== prev.selected || s.pushed !== prev.pushed || s.mapShow !== prev.mapShow || s.family !== prev.family) draw();
    });
    return () => {
      off();
      for (const id of RESULT_LAYERS) controller.clearSolids(id);
    };
  }, [controller]);
}

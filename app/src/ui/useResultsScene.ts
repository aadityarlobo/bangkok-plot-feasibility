// Draws the results on the map. By default: the selected (or pushed) design, opaque, each plate edged so
// storeys can be counted, inside the allowed space drawn as crisp edges over a faint neutral fill. With a
// rule family selected, everything else fades and that rule's effect is drawn large and labelled.
// Runs from store subscriptions, not React renders; a layer is rebuilt only when what it draws changed.

import { useEffect } from 'react';
import type { MapController } from '../scene/MapController';
import { readPalette } from '../scene/colours';
import { ringCircle } from '../scene/geometry';
import { compareEdges, designOutline, envelopeEdges, failures, familyLabels, planOutlines, plateEdges, roadLabels, slopePlane } from '../scene/resultOverlay';
import { attributionFor, designPlanSolids, designSolids, envelopeSolids, focusGroundSolids, focusVolumeSolids, PLATE_INSET, planSolids, RESULT_LAYERS, type ResultLayer } from '../scene/resultSolids';
import { resolveEdges } from '../data/resolve';
import type { Solid } from '../scene/solidLayers';
import { shownDesign, useResultsStore } from '../state/results';
import { useCaseStore } from '../state/store';
import { isMapFamily } from './view/model';

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** How much of the map a selected rule leaves visible around its own effect. */
const FADED = { context: 0.3, design: 0.22, lines: 0.2 };

export function useResultsScene(controller: MapController | null): void {
  useEffect(() => {
    if (!controller) return;
    controller.setSolidOrder(RESULT_LAYERS);
    const memo = new Map<string, { deps: unknown[]; value: unknown }>();
    const once = <T,>(id: string, deps: unknown[], build: () => T): T => {
      const hit = memo.get(id);
      if (hit && sameDeps(hit.deps, deps)) return hit.value as T;
      const value = build();
      memo.set(id, { deps, value });
      return value;
    };

    const draw = () => {
      const s = useResultsStore.getState();
      const r = s.result;
      const c = readPalette();
      const design = shownDesign(s);
      const track = r?.tracks?.[design?.track ?? s.track] ?? null;
      const family = s.family && isMapFamily(s.family) ? s.family : null;
      const focus = family !== null;
      const showSpace = s.mapShow !== 'design';
      const showDesign = s.mapShow !== 'space';
      const attr = r ? attributionFor(r.attributionByTrack, r.attribution, track) : null;
      const fail = once('fail', [design, track], () => failures(design, track));
      const floorHeight = r ? r.input.floorHeight : 3;
      // The 2D view draws plan shapes: the ground plate filled, every floor and slice step as an outline.
      const cs = useCaseStore.getState();
      const plan = cs.dimension === '2d';

      const solids: Record<ResultLayer, readonly Solid[]> = {
        'focus-ground': once('focus-ground', [family, attr, design], () => focusGroundSolids(family, attr, design)),
        design: once('design', [design, showDesign, fail, plan], () => (!showDesign ? [] : plan ? designPlanSolids(design, fail.levels) : designSolids(design, fail.levels))),
        envelope: once('envelope', [track, showSpace, focus, plan], () => (showSpace && !focus && !plan ? envelopeSolids(track) : [])),
        'focus-volume': once('focus-volume', [family, attr, track, plan], () => {
          const v = focusVolumeSolids(family, attr, track, floorHeight);
          return plan ? planSolids(v) : v;
        }),
      };
      const opacity: Record<ResultLayer, number> = {
        'focus-ground': 1,
        design: focus ? FADED.design : 1,
        // With both shown, the allowed space's fill stays faint, so it does not wash out the design's tint.
        envelope: s.mapShow === 'space' ? 0.2 : 0.06,
        'focus-volume': 0.42,
      };
      const batch: Record<string, { solids: readonly Solid[]; opacity: number }> = {};
      for (const id of RESULT_LAYERS) batch[id] = { solids: solids[id], opacity: opacity[id] };
      controller.setSolidsBatch(batch);

      const envLines = once('env-lines', [track, plan], () => (plan ? (track?.allowed ? planOutlines(track.slices) : []) : envelopeEdges(track)));
      controller.setOverlay('envelope', showSpace ? { lines: [{ segments: envLines, colour: c['--envelope-edge'], alpha: focus ? FADED.lines : 0.75 }] } : null);
      const floorLines = once('design-lines', [design, plan], () => (plan ? (design?.available ? planOutlines(design.floors.slice(1), PLATE_INSET) : []) : plateEdges(design)));
      const outline = once('design-outline', [design, plan], () => (plan ? (design?.available ? planOutlines(design.floors.slice(0, 1), PLATE_INSET) : []) : designOutline(design)));
      controller.setOverlay(
        'design',
        showDesign
          ? {
              lines: [
                { segments: floorLines, colour: c['--floor-edge'], alpha: focus ? FADED.lines : 0.9 },
                { segments: outline, colour: c['--design-edge'], alpha: focus ? FADED.lines : 1 },
              ],
            }
          : null,
      );
      const other = r && s.compare && !focus ? (r.designs.find((d) => d.id === s.compare) ?? null) : null;
      const compareLines = once('compare-lines', [other, plan], () => (plan ? (other?.available ? planOutlines(other.floors) : []) : compareEdges(other)));
      controller.setOverlay('compare', other ? { lines: [{ segments: compareLines, colour: c['--compare-edge'], alpha: 0.9 }], labels: [] } : null);
      controller.setOverlay('fail', fail.label && !focus ? { labels: [fail.label] } : null);

      if (r && family) {
        const labels = familyLabels(family, r, design, track, attr);
        // The slope is a plane rising in 3D; the 2D plan keeps its labels only.
        const plane = family === 'height' && !plan ? once('slope', [r, design], () => slopePlane(r, design)) : null;
        controller.setOverlay('family', {
          labels: plane ? [...labels, plane.label] : labels,
          triangles: plane ? [{ triangles: plane.triangles, colour: c['--rule-height'], alpha: 0.22 }] : [],
          lines: plane ? [{ segments: plane.edges, colour: c['--rule-height'], alpha: 0.95 }] : [],
        });
      } else controller.setOverlay('family', null);
      // A road the auto rule took as the nearest one says so on the map, as in the edge list.
      const nearest = new Map<string, number>();
      if (r && cs.site) {
        for (const d of resolveEdges(cs.inputs, cs.site)) {
          if (d.roadKey && d.nearestGap != null) nearest.set(d.roadKey, Math.min(d.nearestGap, nearest.get(d.roadKey) ?? Infinity));
        }
      }
      const nearKey = [...nearest].map(([k, g]) => `${k}:${Math.round(g)}`).join(',');
      controller.setOverlay('roads', r ? { labels: once('road-labels', [r, nearKey], () => roadLabels(r, nearest)) } : null);

      controller.setContextOpacity(focus ? FADED.context : 1);
      // Keep map names off the result: a circle round the plot, wider for a taller building.
      if (r && r.input.plot.length >= 3) {
        const { centre, radius } = ringCircle(r.input.plot);
        const tall = Math.max(design?.height.withRoof ?? 0, ...(track?.slices.map((x) => x.top) ?? [0]));
        controller.setLabelClearance({ centre, radius: Math.round(radius + 25 + tall * 1.2) });
      } else controller.setLabelClearance(null);
    };

    draw();
    const off = useResultsStore.subscribe((s, prev) => {
      if (s.result !== prev.result || s.track !== prev.track || s.selected !== prev.selected || s.pushed !== prev.pushed || s.mapShow !== prev.mapShow || s.family !== prev.family || s.compare !== prev.compare) draw();
    });
    // The palette is read from CSS variables: redraw after a theme change.
    const offTheme = useCaseStore.subscribe((s, prev) => {
      if (s.theme !== prev.theme) requestAnimationFrame(() => {
        memo.clear();
        draw();
      });
      else if (s.dimension !== prev.dimension) draw();
    });
    return () => {
      off();
      offTheme();
      for (const id of RESULT_LAYERS) controller.clearSolids(id);
      for (const id of ['envelope', 'design', 'compare', 'fail', 'family', 'roads']) controller.setOverlay(id, null);
    };
  }, [controller]);
}

// Draws the results on the map. By default: the selected (or pushed) design as a building, standing on its
// ground (open, planted, fire lane), inside the allowed space drawn as tinted faces with crisp edges. A
// compared design stands with it in a cool tone, each tagged with its letter. With a rule family selected,
// everything else fades and that rule's effect is drawn large and labelled.
// Runs from store subscriptions, not React renders; a layer is rebuilt only when what it draws changed.
// Colours are passed as palette tokens: the map controller resolves them, so a theme change needs no redraw.

import { useEffect } from 'react';
import type { MapController } from '../scene/MapController';
import { ringCircle } from '../scene/geometry';
import { compareEdges, designOutline, designTag, envelopeEdges, failures, familyLabels, planOutlines, plateEdges, roadLabels, slopePlane } from '../scene/resultOverlay';
import {
  attributionFor,
  buildingSolids,
  COMPARE_INSET,
  compareSolids,
  designPlanSolids,
  envelopeSolids,
  focusGroundSolids,
  focusVolumeSolids,
  groundSolids,
  PLATE_INSET,
  planSolids,
  RESULT_LAYERS,
  type ResultLayer,
} from '../scene/resultSolids';
import { resolveEdges } from '../data/resolve';
import type { Solid } from '../scene/solidLayers';
import { shownDesign, useResultsStore } from '../state/results';
import { useCaseStore } from '../state/store';
import { isMapFamily } from './view/model';

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** How much of the map a selected rule leaves visible around its own effect. */
const FADED = { context: 0.3, design: 0.22, lines: 0.2 };

/** The allowed space's faces: solid enough to read as a shape alone, a light tint round a design. */
const SPACE_FACES = { alone: 0.42, withDesign: 0.13, comparing: 0.07 };
const SPACE_EDGES = { alone: 0.95, withDesign: 0.8, comparing: 0.45 };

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
      const design = shownDesign(s);
      const track = r?.tracks?.[design?.track ?? s.track] ?? null;
      const family = s.family && isMapFamily(s.family) ? s.family : null;
      const focus = family !== null;
      const showSpace = s.mapShow !== 'design';
      const showDesign = s.mapShow !== 'space';
      const attr = r ? attributionFor(r.attributionByTrack, r.attribution, track) : null;
      const fail = once('fail', [design, track], () => failures(design, track));
      const floorHeight = r ? r.input.floorHeight : 3;
      const type = r?.input.buildingType ?? 'condo';
      // The 2D view draws plan shapes: the ground plate filled, every floor and slice step as an outline.
      const cs = useCaseStore.getState();
      const plan = cs.dimension === '2d';
      const other = r && s.compare && !focus && showDesign ? (r.designs.find((d) => d.id === s.compare && d.id !== design?.id) ?? null) : null;
      const comparing = other !== null && other.available;

      const solids: Record<ResultLayer, readonly Solid[]> = {
        'design-ground': once('design-ground', [design, showDesign, plan], () => (showDesign ? groundSolids(design, !plan) : [])),
        'focus-ground': once('focus-ground', [family, attr, design], () => focusGroundSolids(family, attr, design)),
        design: once('design', [design, showDesign, fail, plan, type], () => (!showDesign ? [] : plan ? designPlanSolids(design, fail.levels) : buildingSolids(design, type, fail.levels))),
        compare: once('compare', [other, plan], () => (plan ? designPlanSolids(other).map((x) => ({ ...x, tone: '--scene-compare' as const })) : compareSolids(other))),
        envelope: once('envelope', [track, showSpace, focus, plan], () => (showSpace && !focus && !plan ? envelopeSolids(track) : [])),
        'focus-volume': once('focus-volume', [family, attr, track, plan], () => {
          const v = focusVolumeSolids(family, attr, track, floorHeight);
          return plan ? planSolids(v) : v;
        }),
      };
      const spaceAlone = s.mapShow === 'space';
      const opacity: Record<ResultLayer, number> = {
        'design-ground': focus ? FADED.design : 1,
        'focus-ground': 1,
        design: focus ? FADED.design : 1,
        compare: plan ? 0.55 : 0.5,
        envelope: spaceAlone ? SPACE_FACES.alone : comparing ? SPACE_FACES.comparing : SPACE_FACES.withDesign,
        'focus-volume': 0.42,
      };
      const batch: Record<string, { solids: readonly Solid[]; opacity: number; gradient?: boolean }> = {};
      // The allowed space's faces are shaded by the light only, without the darkening toward the ground.
      for (const id of RESULT_LAYERS) batch[id] = { solids: solids[id], opacity: opacity[id], gradient: id !== 'envelope' };
      controller.setSolidsBatch(batch);

      const envLines = once('env-lines', [track, plan], () => (plan ? (track?.allowed ? planOutlines(track.slices) : []) : envelopeEdges(track)));
      const edgeAlpha = focus ? FADED.lines : spaceAlone ? SPACE_EDGES.alone : comparing ? SPACE_EDGES.comparing : SPACE_EDGES.withDesign;
      controller.setOverlay('envelope', showSpace ? { lines: [{ segments: envLines, colour: '--scene-space-edge', alpha: edgeAlpha, width: plan ? 1.5 : 2 }] } : null);
      const floorLines = once('design-lines', [design, plan], () => (plan ? (design?.available ? planOutlines(design.floors.slice(1), PLATE_INSET) : []) : plateEdges(design)));
      const outline = once('design-outline', [design, plan], () => (plan ? (design?.available ? planOutlines(design.floors.slice(0, 1), PLATE_INSET) : []) : designOutline(design)));
      const tag = comparing && !plan ? designTag(design, 'tag') : null;
      controller.setOverlay(
        'design',
        showDesign
          ? {
              lines: [
                { segments: floorLines, colour: '--scene-design-edge', alpha: focus ? FADED.lines * 0.6 : plan ? 0.9 : 0.35 },
                { segments: outline, colour: '--scene-design-edge', alpha: focus ? FADED.lines : 1, width: 1.5, xray: comparing ? 0.4 : 0 },
              ],
              labels: tag ? [tag] : [],
            }
          : null,
      );
      const compareLines = once('compare-lines', [other, plan], () => (plan ? (other?.available ? planOutlines(other.floors, COMPARE_INSET) : []) : compareEdges(other)));
      const compareFloors = once('compare-floors', [other, plan], () => (plan || !other ? [] : plateEdges(other, COMPARE_INSET)));
      const otherTag = comparing && !plan ? designTag(other, 'tag-compare') : null;
      controller.setOverlay(
        'compare',
        comparing
          ? {
              lines: [
                { segments: compareFloors, colour: '--scene-compare-edge', alpha: 0.55 },
                // Seen through the selected design too, dimmer, so a smaller or lower design never vanishes inside it.
                { segments: compareLines, colour: '--scene-compare-edge', alpha: 1, width: 2, xray: 0.55 },
              ],
              labels: otherTag ? [otherTag] : [],
            }
          : null,
      );
      controller.setOverlay('fail', fail.label && !focus ? { labels: [fail.label] } : null);

      if (r && family) {
        const labels = familyLabels(family, r, design, track, attr);
        // The slope is a plane rising in 3D; the 2D plan keeps its labels only.
        const plane = family === 'height' && !plan ? once('slope', [r, design], () => slopePlane(r, design)) : null;
        controller.setOverlay('family', {
          labels: plane ? [...labels, plane.label] : labels,
          triangles: plane ? [{ triangles: plane.triangles, colour: '--rule-height', alpha: 0.22 }] : [],
          lines: plane ? [{ segments: plane.edges, colour: '--rule-height', alpha: 0.95, width: 2 }] : [],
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
      const tall = Math.max(design?.height.withRoof ?? 0, other?.height.withRoof ?? 0, ...(showSpace && track?.allowed ? track.slices.map((x) => x.top) : [0]));
      if (r && r.input.plot.length >= 3) {
        const { centre, radius } = ringCircle(r.input.plot);
        controller.setLabelClearance({ centre, radius: Math.round(radius + 25 + tall * 1.2) });
      } else controller.setLabelClearance(null);
      // A fit keeps the whole of what is drawn in view.
      controller.setFrameHeight(tall);
    };

    draw();
    const off = useResultsStore.subscribe((s, prev) => {
      if (s.result !== prev.result || s.track !== prev.track || s.selected !== prev.selected || s.pushed !== prev.pushed || s.mapShow !== prev.mapShow || s.family !== prev.family || s.compare !== prev.compare) draw();
    });
    const offCase = useCaseStore.subscribe((s, prev) => {
      if (s.dimension !== prev.dimension) draw();
    });
    return () => {
      off();
      offCase();
      for (const id of RESULT_LAYERS) controller.clearSolids(id);
      for (const id of ['envelope', 'design', 'compare', 'fail', 'family', 'roads']) controller.setOverlay(id, null);
    };
  }, [controller]);
}

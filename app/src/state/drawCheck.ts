// What the draw bar says while an outline is being drawn, and whether Finish is allowed. Pure.

import type { LngLat, ZoneFeature } from '../types';
import { bboxCentre, lngLatArea, makeProjection, pointInRing, ringSelfCrosses } from '../data/geo';
import { formatOneDp, formatWhole } from '../data/units';
import { MODEL } from '../rules';
import { DRAW_MIN_ZOOM } from './view';

export interface DrawState {
  /** The sentence in the draw bar. */
  text: string;
  /** Map clicks place corners. */
  canPlace: boolean;
  /** Why Finish is disabled, or null when it may be pressed. */
  blocked: string | null;
  /** The text is a problem (shown in the failure colour). */
  problem: boolean;
}

/** True when the point is inside one of the zone's polygons (outside its holes). */
export function inZone(p: LngLat, zone: ZoneFeature): boolean {
  return zone.polygons.some((poly) => poly.length > 0 && pointInRing(p, poly[0]) && !poly.slice(1).some((hole) => pointInRing(p, hole)));
}

export function drawState(draft: readonly LngLat[], zoom: number, zone: ZoneFeature | null): DrawState {
  const n = draft.length;
  if (zoom < DRAW_MIN_ZOOM) {
    return { text: 'Zoom in to a street to place corners', canPlace: false, blocked: n < 3 ? 'Place at least 3 corners.' : 'Zoom in first.', problem: false };
  }
  if (zone && draft.some((p) => !inZone(p, zone))) {
    return { text: `A corner is outside zone ${zone.code}`, canPlace: true, blocked: `Every corner must be inside zone ${zone.code}.`, problem: true };
  }
  if (n < 3) return { text: `Corner ${n + 1}: tap the map`, canPlace: true, blocked: 'Place at least 3 corners.', problem: false };
  const proj = makeProjection(bboxCentre([...draft]));
  if (n >= 4 && ringSelfCrosses(draft.map(proj.toXY))) {
    return { text: 'The outline crosses itself', canPlace: true, blocked: 'Move a corner so the outline does not cross itself.', problem: true };
  }
  const area = lngLatArea([...draft]);
  if (area < MODEL.minPlotArea) {
    return { text: `${formatOneDp(area)} sq m: under ${formatWhole(MODEL.minPlotArea)} sq m`, canPlace: true, blocked: `A plot needs at least ${formatWhole(MODEL.minPlotArea)} sq m.`, problem: true };
  }
  if (area > MODEL.maxPlotArea) {
    return { text: `${formatWhole(area)} sq m: over ${formatWhole(MODEL.maxPlotArea)} sq m`, canPlace: true, blocked: `The tool handles plots up to ${formatWhole(MODEL.maxPlotArea)} sq m.`, problem: true };
  }
  return { text: `${n} corners, ${formatOneDp(area)} sq m`, canPlace: true, blocked: null, problem: false };
}

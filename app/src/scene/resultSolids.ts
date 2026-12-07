// Builds the extruded solids for the results. Pure: lon/lat polygons and heights come straight from the
// engine result; the only arithmetic is drawing offsets (a thin gap between storeys, slab thicknesses, a
// 5 cm inset so a plate never shares a face with the allowed space), never a number shown on screen.
//
// Draw order, bottom to top (see RESULT_LAYERS): what a rule takes off the ground, the selected design
// (opaque), the allowed space (a faint fill; its edges are lines in resultOverlay.ts), and the volumes a
// rule rules out (translucent).

import type { Attribution, Design, LevelRegion, LngLatMulti, TrackResult } from '../engine';
import type { MapFamily } from '../ui/view/model';
import { insetMulti } from './geometry';
import type { Solid } from './solidLayers';

export const RESULT_LAYERS = ['focus-ground', 'design', 'envelope', 'focus-volume'] as const;
export type ResultLayer = (typeof RESULT_LAYERS)[number];

/** Thickness of a rule's strips and areas, raised a little above the ground so they read, m. */
export const GROUND_SLAB = 0.5;
/** Thickness of the plane marking the floor area cap, m. */
export const CAP_BAND = 0.35;
/** The design's plates sit this far inside the allowed space's faces, m. */
export const PLATE_INSET = 0.05;
/** Gap left under each storey's ceiling so floors can be counted, as a share of the storey (capped). */
const FLOOR_GAP_SHARE = 0.12;
const FLOOR_GAP_MAX = 0.4;

const solidsOf = (multi: LngLatMulti, base: number, height: number, tone: Solid['tone']): Solid[] => multi.map((polygon) => ({ polygon, base, height, tone }));

export const floorGap = (base: number, top: number): number => Math.min(FLOOR_GAP_MAX, (top - base) * FLOOR_GAP_SHARE);

/** The track's slices, stacked, in one neutral tone: the space a building may fill. */
export function envelopeSolids(track: TrackResult | null): Solid[] {
  if (!track || !track.allowed || !track.slices.length) return [];
  return track.slices.flatMap((s) => solidsOf(s.polygons, s.base, s.top, '--envelope'));
}

/**
 * Each storey as its own plate, inset 5 cm, with a thin gap so storeys can be counted. Floors that break
 * a rule are drawn in the failure colour.
 */
export function designSolids(design: Design | null, failing: ReadonlySet<number> = new Set()): Solid[] {
  if (!design || !design.available) return [];
  return design.floors.flatMap((f) => {
    const gap = floorGap(f.base, f.top);
    const tone = failing.has(f.level) ? '--fail' : f.level % 2 ? '--floor-a' : '--floor-b';
    return solidsOf(insetMulti(f.polygons, PLATE_INSET), f.base, f.top - gap, tone);
  });
}

/** Thickness of a plan shape in the 2D view, m: flat on the ground, so nothing leans with perspective. */
export const PLAN_SLAB = 0.3;

/** For the 2D view: the same solids laid flat on the ground as plan shapes. */
export function planSolids(solids: readonly Solid[]): Solid[] {
  return solids.map((s) => ({ ...s, base: 0, height: Math.min(PLAN_SLAB, s.height) }));
}

/** For the 2D view: the design's ground plate, filled with the design tint (red where it fails). */
export function designPlanSolids(design: Design | null, failing: ReadonlySet<number> = new Set()): Solid[] {
  if (!design || !design.available || !design.floors.length) return [];
  const ground = design.floors[0];
  const tone = failing.has(ground.level) ? '--fail' : '--floor-a';
  return solidsOf(insetMulti(ground.polygons, PLATE_INSET), 0, PLAN_SLAB, tone);
}

/** What the attribution track is for this design: the design's own track, else the main attribution. */
export function attributionFor(byTrack: Record<string, Attribution> | null | undefined, fallback: Attribution | null, track: TrackResult | null): Attribution | null {
  if (!track) return null;
  return byTrack?.[track.id] ?? (fallback?.track === track.id ? fallback : null);
}

/** A level's base and top: the engine's own, else the track's slice at that level (older results). */
export function levelSpan(r: LevelRegion, track: TrackResult, floorHeight: number): { base: number; top: number } {
  if (Number.isFinite(r.base) && Number.isFinite(r.top)) return { base: r.base, top: r.top };
  const s = track.slices.find((x) => x.level === r.level);
  return s ? { base: s.base, top: s.top } : { base: (r.level - 1) * floorHeight, top: r.level * floorHeight };
}

const levelSolids = (regions: readonly LevelRegion[], tone: Solid['tone'], track: TrackResult, floorHeight: number): Solid[] =>
  regions.flatMap((r) => {
    const { base, top } = levelSpan(r, track, floorHeight);
    return solidsOf(r.polygons, base, top, tone);
  });

/** What a rule family takes off the ground: setback strips, or the open ground and the fire lane. */
export function focusGroundSolids(family: MapFamily | null, attr: Attribution | null, design: Design | null): Solid[] {
  if (family === 'setback' && attr) return solidsOf(attr.setback, 0, GROUND_SLAB, '--map-setback');
  if (family === 'open' && design?.available) {
    const open = (design as Partial<Design>).openPolygons ?? [];
    const lane = (design as Partial<Design>).fireLanePolygons ?? design.fireLane ?? [];
    return [...solidsOf(open, 0, GROUND_SLAB, '--rule-open'), ...solidsOf(lane, 0, GROUND_SLAB + 0.1, '--fire-lane')];
  }
  return [];
}

/** The volumes a rule family rules out: above the slope, or above the cap with the cap level as a plane. */
export function focusVolumeSolids(family: MapFamily | null, attr: Attribution | null, track: TrackResult | null, floorHeight: number): Solid[] {
  if (!attr || !track) return [];
  if (family === 'height') return levelSolids(attr.height, '--rule-height', track, floorHeight);
  if (family === 'area') {
    const out = levelSolids(attr.area, '--rule-area', track, floorHeight);
    const cap = track.capLevel;
    const slice = cap ? track.slices.find((s) => s.level === cap.level) : undefined;
    if (cap && slice) out.push(...solidsOf(slice.polygons, cap.height, cap.height + CAP_BAND, '--rule-area'));
    return out;
  }
  return [];
}

// Builds the extruded solids for the results: the allowed space of a track, its coverage-limited
// ground plate and the level where the floor area cap is reached (SPEC 15.I), a design's floors with
// its fire lane and planted ground, and what a rule family removed (rule attribution). Pure: lon/lat
// polygons and heights come straight from the engine result; the only arithmetic is drawing offsets
// (a thin gap between storeys, slab thicknesses), never a number shown on screen.

import type { Attribution, Design, LevelRegion, LngLatMulti, TrackResult } from '../engine';
import type { LngLat } from '../types';
import type { MapFamily } from '../ui/view/model';
import type { Solid } from './solidLayers';

export const RESULT_LAYERS = ['envelope', 'plate', 'ground', 'design', 'cap', 'highlight'] as const;
export type ResultLayer = (typeof RESULT_LAYERS)[number];

export const LAYER_OPACITY: Record<ResultLayer, number> = {
  envelope: 0.3,
  plate: 0.55,
  ground: 0.85,
  design: 0.94,
  cap: 0.95,
  highlight: 0.78,
};

/** Thickness of flat things drawn on the ground (strips, plates, lanes), m. */
export const GROUND_SLAB = 0.4;
/** Thickness of the band marking the floor area cap, m. */
export const CAP_BAND = 0.5;
/** Gap left under each storey's ceiling so floors can be counted, as a share of the storey (capped). */
const FLOOR_GAP_SHARE = 0.12;
const FLOOR_GAP_MAX = 0.4;

const solidsOf = (multi: LngLatMulti, base: number, height: number, tone: Solid['tone']): Solid[] => multi.map((polygon) => ({ polygon, base, height, tone }));

/** The track's slices, stacked. Slices the height slope has cut are tinted so the slope face reads. */
export function envelopeSolids(track: TrackResult): Solid[] {
  if (!track.allowed || !track.slices.length) return [];
  const full = track.slices[0].area;
  return track.slices.flatMap((s) => solidsOf(s.polygons, s.base, s.top, s.area < full ? '--envelope-cut' : '--envelope'));
}

export function plateSolids(track: TrackResult): Solid[] {
  if (!track.allowed || !track.groundPlate) return [];
  return [{ polygon: track.groundPlate, base: 0, height: GROUND_SLAB, tone: '--envelope-plate' }];
}

/** A band at the height where the fill design reaches the floor area cap, the size of that level's slice. */
export function capSolids(track: TrackResult): Solid[] {
  const cap = track.capLevel;
  if (!track.allowed || !cap) return [];
  const slice = track.slices.find((s) => s.level === cap.level);
  if (!slice) return [];
  return solidsOf(slice.polygons, cap.height, cap.height + CAP_BAND, '--rule-area');
}

/** Each storey as its own plate, with a thin gap and alternating tones so storeys can be counted. */
export function designSolids(design: Design): Solid[] {
  if (!design.available) return [];
  return design.floors.flatMap((f) => {
    const gap = Math.min(FLOOR_GAP_MAX, (f.top - f.base) * FLOOR_GAP_SHARE);
    return solidsOf(f.polygons, f.base, f.top - gap, f.level % 2 ? '--floor-a' : '--floor-b');
  });
}

/**
 * The design's ground: the plot in the planted tone, with the fire lane over it. The building stands on top,
 * so what stays visible in the planted tone is the plot minus the building minus the lane.
 * The engine gives no planted polygon, so it is not cut out exactly; see the report.
 */
export function groundSolids(design: Design, plot: readonly LngLat[]): Solid[] {
  if (!design.available || plot.length < 3) return [];
  const out: Solid[] = [{ polygon: [[...plot]], base: 0, height: GROUND_SLAB / 2, tone: '--planted' }];
  if (design.fireLane) out.push(...solidsOf(design.fireLane, 0, GROUND_SLAB, '--fire-lane'));
  return out;
}

function levelSpan(track: TrackResult | null, level: number, floorHeight: number): { base: number; top: number } {
  const s = track?.slices.find((x) => x.level === level);
  return s ? { base: s.base, top: s.top } : { base: (level - 1) * floorHeight, top: level * floorHeight };
}

const levelSolids = (regions: readonly LevelRegion[], track: TrackResult | null, floorHeight: number, tone: Solid['tone']): Solid[] =>
  regions.flatMap((r) => {
    const { base, top } = levelSpan(track, r.level, floorHeight);
    return solidsOf(r.polygons, base, top, tone);
  });

/** What one rule family removed, from the engine's attribution. */
export function highlightSolids(family: MapFamily | null, attribution: Attribution | null, track: TrackResult | null, floorHeight: number): Solid[] {
  if (!family || !attribution) return [];
  switch (family) {
    case 'setback':
      return solidsOf(attribution.setback, 0, GROUND_SLAB * 1.5, '--rule-setback');
    case 'open':
      return solidsOf(attribution.open, 0, GROUND_SLAB * 1.5, '--rule-open');
    case 'height':
      return levelSolids(attribution.height, track, floorHeight, '--rule-height');
    case 'area':
      return levelSolids(attribution.area, track, floorHeight, '--rule-area');
  }
}

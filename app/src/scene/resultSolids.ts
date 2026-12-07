// Builds the extruded solids for the results. Pure: lon/lat polygons and heights come straight from the
// engine result; the only arithmetic is drawing offsets (a thin gap between storeys, slab thicknesses, a
// 5 cm inset so a plate never shares a face with the allowed space), never a number shown on screen.
//
// Draw order, bottom to top (see RESULT_LAYERS): the design's ground (open, planted, fire lane, trees),
// what a rule takes off the ground, the selected design (opaque), the compared design (translucent, cool),
// the allowed space (tinted faces; its edges are lines in resultOverlay.ts), and the volumes a rule rules
// out (translucent).
//
// A design is drawn as a concept building without changing any outline or height: each storey is split, by
// tone only, into a window band and a thin floor edge at its ceiling, and the roof allowance is a low
// element set in from the top floor's edge, ending exactly at the "with roof" height.

import type { Attribution, Design, LevelRegion, LngLatMulti, TrackResult } from '../engine';
import { difference } from '../engine/clipper';
import { erodeParts } from '../engine/buffer';
import { orientPoly, pointInPoly, type Poly } from '../engine/geom';
import { makeProjection } from '../data/geo';
import type { BuildingType, LngLat } from '../types';
import type { MapFamily } from '../ui/view/model';
import type { ColourToken } from './colours';
import { insetMulti } from './geometry';
import type { Solid } from './solidLayers';

export const RESULT_LAYERS = ['design-ground', 'focus-ground', 'design', 'compare', 'envelope', 'focus-volume'] as const;
export type ResultLayer = (typeof RESULT_LAYERS)[number];

/** Thickness of a rule's strips and areas, raised a little above the ground so they read, m. */
export const GROUND_SLAB = 0.5;
/** Thickness of the plane marking the floor area cap, m. */
export const CAP_BAND = 0.35;
/** The design's plates sit this far inside the allowed space's faces, m. */
export const PLATE_INSET = 0.05;

const solidsOf = (multi: LngLatMulti, base: number, height: number, tone: Solid['tone']): Solid[] => multi.map((polygon) => ({ polygon, base, height, tone }));


/** The track's slices, stacked, in one neutral tone: the space a building may fill. */
export function envelopeSolids(track: TrackResult | null): Solid[] {
  if (!track || !track.allowed || !track.slices.length) return [];
  return track.slices.flatMap((s) => solidsOf(s.polygons, s.base, s.top, '--scene-space'));
}

// ---------------------------------------------------------------- the design as a building

/**
 * Height of the floor edge at each storey's ceiling, m: the slab and a solid sill. Flats have a deeper
 * solid band under the windows than offices, whose fronts are mostly glass; a parking floor shows its slab.
 */
export const FLOOR_EDGE: Record<BuildingType | 'parking', number> = { condo: 0.7, office: 0.4, parking: 0.5 };

/**
 * The floors that hold the parking counted inside the floor area. The engine gives the parking area, not
 * which floors hold it; we assume the lowest floors, filled from the ground up, and draw a floor as parking
 * when at least half of it is (an assumption for the picture only, no figure depends on it).
 */
export function parkingLevels(design: Design | null): Set<number> {
  const out = new Set<number>();
  if (!design || !design.available) return out;
  let left = design.usable?.parkingArea ?? 0;
  for (const f of design.floors) {
    if (left < f.area / 2 || f.area <= 0) break;
    out.add(f.level);
    left -= f.area;
  }
  return out;
}

/**
 * The selected design as a building: per storey a window band and a floor edge (both inside the storey's
 * own base and top), parking and podium floors in their own tones, failing storeys in the failure colour,
 * and the roof allowance on top.
 */
export function buildingSolids(design: Design | null, type: BuildingType, failing: ReadonlySet<number> = new Set()): Solid[] {
  if (!design || !design.available || !design.floors.length) return [];
  const parking = parkingLevels(design);
  const podium = design.podiumFloors ?? 0;
  const last = design.floors[design.floors.length - 1].level;
  const out: Solid[] = [];
  for (const f of design.floors) {
    const plate = insetMulti(f.polygons, PLATE_INSET);
    const isParking = parking.has(f.level);
    const isPodium = f.level <= podium;
    const edge = Math.min(FLOOR_EDGE[isParking ? 'parking' : type], (f.top - f.base) * 0.35);
    const band: ColourToken = failing.has(f.level) ? '--fail' : isParking ? '--scene-parking' : isPodium ? '--scene-podium' : '--scene-glass';
    // The podium's top and the roof read as roofs; every other floor edge as the wall.
    const cap: ColourToken = f.level === last || (isPodium && f.level === podium) ? '--scene-roof' : '--scene-wall';
    out.push(...solidsOf(plate, f.base, f.top - edge, band), ...solidsOf(plate, f.top - edge, f.top, cap));
  }
  out.push(...roofSolids(design));
  return out;
}

/** The design as a building with flats' proportions (kept for older callers). */
export const designSolids = (design: Design | null, failing: ReadonlySet<number> = new Set()): Solid[] => buildingSolids(design, 'condo', failing);

/** How far the roof element is set in from the top floor's edge, m (less on a small plate). */
export const ROOF_SET_IN = [2, 1, 0.5] as const;

/** A polygon shrunk by `d` metres with the engine's own clipping, in lon/lat; empty when nothing is left. */
function shrink(poly: readonly LngLat[][], d: number): LngLat[][][] {
  const first = poly[0]?.[0];
  if (!first) return [];
  const proj = makeProjection(first);
  const local = orientPoly(poly.map((r) => r.map(proj.toXY)) as Poly);
  const left = difference([local], erodeParts(local, d));
  return left.filter((p) => Math.abs(ringArea(p[0])) > 4).map((p) => p.map((r) => r.map((q) => proj.toLngLat(q as [number, number]))));
}

const ringArea = (r: readonly (readonly number[])[]): number => r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2;

/** The roof allowance: a low element set in from the top floor, from the roof deck to the "with roof" height. */
export function roofSolids(design: Design | null): Solid[] {
  if (!design || !design.available || !design.floors.length) return [];
  const deck = design.heights?.roofDeck.value ?? design.height.roofDeck;
  const withRoof = design.heights?.withRoof.value ?? design.height.withRoof;
  if (!(withRoof > deck + 0.05)) return [];
  const top = design.floors[design.floors.length - 1];
  for (const d of ROOF_SET_IN) {
    const parts = top.polygons.flatMap((p) => shrink(p, d));
    if (parts.length) return parts.map((polygon) => ({ polygon, base: deck, height: withRoof, tone: '--scene-roof-plant' as const }));
  }
  return [];
}

/** Thickness of the ground layers, m: open ground, fire lane paving, planted ground (highest wins). */
export const GROUND = { open: 0.04, lane: 0.1, planted: 0.14 } as const;
/** Trees: spacing on a grid, clearance from the edge of the planted ground, size, and a cap on how many. */
const TREE = { spacing: 7, clear: 2.2, trunk: 0.22, trunkTop: 2.4, crown: 2.1, crownBase: 1.9, crownTop: 6.2, max: 48 } as const;

/** A regular polygon round a point, in lon/lat. */
function disc(proj: ReturnType<typeof makeProjection>, c: [number, number], r: number, n: number): LngLat[][] {
  return [Array.from({ length: n }, (_, i) => proj.toLngLat([c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]))];
}

/** Grid points inside the planted ground, clear of its edges: where simple trees stand. Never a measured fact. */
export function treePoints(planted: LngLatMulti): { proj: ReturnType<typeof makeProjection>; points: [number, number][] } | null {
  const first = planted[0]?.[0]?.[0];
  if (!first) return null;
  const proj = makeProjection(first);
  const polys = planted.map((p) => p.map((r) => r.map(proj.toXY)));
  const all = polys.flatMap((p) => p[0]);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const clearOf = (q: [number, number]) =>
    polys.every((p) =>
      p.every((ring) =>
        ring.every((a, i) => {
          const b = ring[(i + 1) % ring.length];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy) >= TREE.clear;
        }),
      ),
    );
  for (let spacing: number = TREE.spacing; spacing < 60; spacing *= 1.4) {
    const points: [number, number][] = [];
    const x0 = Math.min(...xs) + spacing / 2;
    const y0 = Math.min(...ys) + spacing / 2;
    for (let x = x0; x < Math.max(...xs); x += spacing) {
      for (let y = y0; y < Math.max(...ys); y += spacing) {
        const q: [number, number] = [x, y];
        if (polys.some((p) => pointInPoly(q, p as Poly)) && clearOf(q)) points.push(q);
      }
    }
    if (points.length <= TREE.max) return { proj, points };
  }
  return { proj, points: [] };
}

/** The design's ground from the engine's polygons: open ground plain, the fire lane paved, planting green with trees. */
export function groundSolids(design: Design | null, trees = true): Solid[] {
  if (!design || !design.available) return [];
  const d = design as Partial<Design>;
  const out = [
    ...solidsOf(d.openPolygons ?? [], 0, GROUND.open, '--scene-open'),
    ...solidsOf(d.fireLanePolygons ?? design.fireLane ?? [], 0, GROUND.lane, '--scene-paving'),
    ...solidsOf(d.plantedPolygons ?? [], 0, GROUND.planted, '--scene-planted'),
  ];
  const at = trees ? treePoints(d.plantedPolygons ?? []) : null;
  if (at) {
    for (const q of at.points) {
      out.push({ polygon: disc(at.proj, q, TREE.trunk, 6), base: 0, height: TREE.trunkTop, tone: '--scene-trunk' });
      out.push({ polygon: disc(at.proj, q, TREE.crown, 8), base: TREE.crownBase, height: TREE.crownTop, tone: '--scene-tree' });
    }
  }
  return out;
}

/** The compared design: each storey as one plate in the cool compare tone, a little inside its outline. */
export const COMPARE_INSET = 0.2;
export function compareSolids(design: Design | null): Solid[] {
  if (!design || !design.available) return [];
  return [
    ...design.floors.flatMap((f) => solidsOf(insetMulti(f.polygons, COMPARE_INSET), f.base, f.top, '--scene-compare')),
    ...roofSolids(design).map((s) => ({ ...s, tone: '--scene-compare' as const })),
  ];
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

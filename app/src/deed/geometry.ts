// The plot from a deed, in metres: from the outline read on the paper to a north-up shape whose area is the
// deed's, then turned and moved onto the map so its road edge lies on the road's legal line. Pure.
//
// Paper points are pixels of the picture (x right, y down). Metres are x east, y north. Turns given by the
// user are clockwise on the screen, as the paper's north arrow is.

import { ringSelfCrosses, signedArea, type XY } from '../data/geo';

/** The most the plot turns by itself to lie along the road, degrees. */
export const MAX_ROAD_TURN_DEG = 25;
/** Printed edge lengths and drawn ones may differ by this share before a warning. */
export const LENGTH_TOLERANCE = 0.05;
/** The size from the printed scale and the size from the area may differ by this share before a warning. */
export const SCALE_TOLERANCE = 0.1;

const RAD = Math.PI / 180;

export interface DeedShape {
  /** Counter-clockwise, centred on its centroid, north up, area equal to the deed's. Road edge first when known. */
  points: XY[];
  /** True when edge 0 (points[0] to points[1]) is the road edge read on the paper. */
  roadFirst: boolean;
}

export function rotate(p: XY, deg: number): XY {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}

export function centroid(ring: readonly XY[]): XY {
  const a = signedArea(ring);
  if (Math.abs(a) < 1e-12) {
    const n = ring.length || 1;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const f = x1 * y2 - x2 * y1;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

/**
 * The read outline as a plot in metres: y turned up, turned so the paper's north points up, scaled so its area
 * is `areaSqm`, made counter-clockwise and centred. The road edge (index of its first corner on the paper, or
 * null) becomes edge 0. Null when the outline has under 3 corners or no area.
 */
export function paperToMetres(paper: readonly XY[], areaSqm: number, northTurnDeg: number | null, roadEdge: number | null): DeedShape | null {
  const n = paper.length;
  if (n < 3 || !(areaSqm > 0)) return null;
  // North drawn turned clockwise by t on the paper: turn the shape anticlockwise by t to bring it up.
  let pts: XY[] = paper.map(([x, y]) => rotate([x, -y], northTurnDeg ?? 0));
  let road = roadEdge;
  const a = signedArea(pts);
  if (Math.abs(a) < 1e-9) return null;
  if (a < 0) {
    // Reversed order: paper edge i (corner i to i+1) becomes edge n - 2 - i.
    pts = pts.slice().reverse();
    if (road !== null) road = (((n - 2 - road) % n) + n) % n;
  }
  const k = Math.sqrt(areaSqm / Math.abs(a));
  const c = centroid(pts);
  pts = pts.map(([x, y]) => [(x - c[0]) * k, (y - c[1]) * k]);
  if (road !== null && road > 0) pts = [...pts.slice(road), ...pts.slice(0, road)];
  return { points: pts, roadFirst: road !== null };
}

/** Edge lengths of a closed ring, edge i from point i to point i + 1. */
export function edgeLengths(ring: readonly XY[]): number[] {
  return ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
}

export type ReviewProblem = 'few_corners' | 'crosses';

/** Why the read outline cannot be placed yet, or null. */
export function outlineProblem(paper: readonly XY[]): ReviewProblem | null {
  if (paper.length < 3) return 'few_corners';
  if (ringSelfCrosses(paper)) return 'crosses';
  if (Math.abs(signedArea(paper)) < 1e-9) return 'few_corners';
  return null;
}

/**
 * The largest share by which a printed edge length differs from the same edge drawn at the deed's area, or
 * null when the counts do not match or nothing is printed. `paper` and `printed` are in paper order.
 */
export function lengthMismatch(paper: readonly XY[], areaSqm: number, printed: readonly number[] | null): number | null {
  if (!printed || printed.length !== paper.length || paper.length < 3 || !(areaSqm > 0)) return null;
  const k = Math.sqrt(areaSqm / Math.abs(signedArea(paper)));
  const drawn = edgeLengths(paper).map((l) => l * k);
  let worst = 0;
  for (let i = 0; i < drawn.length; i++) if (printed[i] > 0) worst = Math.max(worst, Math.abs(drawn[i] - printed[i]) / printed[i]);
  return worst;
}

/**
 * How far the size given by the printed scale is from the size given by the area, as a share of the latter
 * (1.0 = 100%). Needs the paper's real size: `mmPerUnit` is millimetres of paper per unit of `paper`.
 */
export function scaleMismatch(paper: readonly XY[], mmPerUnit: number, scale: number, areaSqm: number): number | null {
  if (paper.length < 3 || !(mmPerUnit > 0) || !(scale > 0) || !(areaSqm > 0)) return null;
  const areaFromScale = Math.abs(signedArea(paper)) * (mmPerUnit * scale / 1000) ** 2;
  return Math.abs(Math.sqrt(areaFromScale / areaSqm) - 1);
}

/** The road line near the pointer: a point on it and the unit vector from the road into the land. */
export interface RoadLine {
  at: XY;
  inward: XY;
}

export interface Placement {
  points: XY[];
  /** The road edge lies on the road line (the plot turned by at most MAX_ROAD_TURN_DEG to meet it). */
  onRoad: boolean;
  /** The turn the road fit added, degrees anticlockwise. */
  roadTurnDeg: number;
}

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/**
 * Puts the shape at `pointer` after the user's turn (clockwise degrees). With a road edge and a road line
 * in reach, the plot turns by at most MAX_ROAD_TURN_DEG so its road edge faces the road, and moves so that
 * edge's middle lies on the road line at `road.at`. Otherwise the road edge's middle (or the centre, with
 * no road edge) goes to the pointer.
 */
export function placeShape(shape: DeedShape, userTurnDeg: number, pointer: XY, road: RoadLine | null): Placement {
  const turned = shape.points.map((p) => rotate(p, -userTurnDeg));
  const anchorOf = (pts: XY[]): XY => (shape.roadFirst ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] : [0, 0]);
  const move = (pts: XY[], to: XY): XY[] => {
    const a = anchorOf(pts);
    return pts.map(([x, y]) => [x - a[0] + to[0], y - a[1] + to[1]]);
  };
  if (shape.roadFirst && road) {
    const [p, q] = turned;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > 1e-9) {
      // Outward normal of a counter-clockwise ring's edge is to its right; it should point into the road.
      const out: XY = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
      const delta = wrap((Math.atan2(-road.inward[1], -road.inward[0]) - Math.atan2(out[1], out[0])) / RAD);
      if (Math.abs(delta) <= MAX_ROAD_TURN_DEG + 1e-9) {
        const fitted = turned.map((pt) => rotate(pt, delta));
        return { points: move(fitted, road.at), onRoad: true, roadTurnDeg: delta };
      }
    }
  }
  return { points: move(turned, pointer), onRoad: false, roadTurnDeg: 0 };
}

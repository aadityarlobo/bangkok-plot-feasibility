// Geometry for the two drawings generated from a result: the plan of the plot and a section across the
// governing road. Pure: lon/lat comes from the engine, is projected to local metres about the plot's
// centre, and is scaled to the drawing. Every figure written on a drawing is an engine figure; the only
// arithmetic here is placing things (rotations, extents, scale), never a rule number.

import type { Design, EngineResult, LngLatMulti, TrackResult } from '../../engine';
import type { LngLat } from '../../types';
import { bboxCentre, makeProjection, signedArea, type XY } from '../../data/geo';
import { fmt1, fmt2 } from '../../engine/round';

/** Round scale-bar lengths, metres. */
export const SCALE_BAR_LENGTHS = [5, 10, 20, 50, 100] as const;

/** The longest round length whose bar fits in `maxPx` at `pxPerMetre`. */
export function scaleBarLength(pxPerMetre: number, maxPx: number): number {
  let best: number = SCALE_BAR_LENGTHS[0];
  for (const l of SCALE_BAR_LENGTHS) if (l * pxPerMetre <= maxPx) best = l;
  return best;
}

/** Outward unit normal of edge i of a ring (not closed), whatever the ring's winding. */
export function outwardNormal(ring: readonly XY[], i: number): XY {
  const a = ring[i];
  const b = ring[(i + 1) % ring.length];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  // Counter-clockwise rings have their outside on the right of each edge.
  const ccw = signedArea(ring) > 0;
  return ccw ? [dy / len, -dx / len] : [-dy / len, dx / len];
}

const rotate = (p: XY, phi: number): XY => [p[0] * Math.cos(phi) - p[1] * Math.sin(phi), p[0] * Math.sin(phi) + p[1] * Math.cos(phi)];

/** Rotation (radians, counter-clockwise) that turns edge i's outward normal to point south, so the road runs along the bottom. */
export function roadDownRotation(ring: readonly XY[], i: number): number {
  const n = outwardNormal(ring, i);
  return -Math.PI / 2 - Math.atan2(n[1], n[0]);
}

/** Clockwise screen angle, degrees 0 to 360, of north once the plan is rotated by `phi`. */
export function northAngleDeg(phi: number): number {
  const deg = (-phi * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** The road a drawing is set against: the governing road on a corner plot, else the longest frontage. */
export function referenceRoad(result: EngineResult, track: TrackResult | null): { roadKey: string; edge: number; width: number; name: string | null } | null {
  const plot = result.plot;
  if (!plot || !plot.frontages.length) return null;
  const governing = track?.governingRoadKey ?? null;
  const frontage = plot.frontages.find((f) => f.roadKey === governing) ?? [...plot.frontages].sort((a, b) => b.length - a.length)[0];
  const edge = [...frontage.edgeIndices].sort((a, b) => (plot.edges[b]?.length ?? 0) - (plot.edges[a]?.length ?? 0))[0];
  if (edge === undefined) return null;
  return { roadKey: frontage.roadKey, edge, width: frontage.width, name: frontage.roadName };
}

// ---------------------------------------------------------------- plan

export interface PlanInput {
  plot: readonly LngLat[];
  /** Edge kinds and labels, in input order. */
  edges: readonly { kind: 'road' | 'neighbour' | 'waterway'; length: number; roadName: string | null; width: number | null }[];
  /** Edge that faces the reference road; the plan is turned so it runs along the bottom. Null keeps north up. */
  refEdge: number | null;
  setbacks: LngLatMulti;
  groundPlate: LngLatMulti;
}

export interface PlanLabel {
  x: number;
  y: number;
  text: string;
  /** Rotation in degrees, kept between -90 and 90 so text never reads upside down. */
  angle: number;
  kind: 'edge' | 'road';
}

export interface PlanGeometry {
  width: number;
  height: number;
  outline: string;
  roadEdges: string[];
  setbacks: string;
  plate: string;
  labels: PlanLabel[];
  north: { x: number; y: number; angle: number };
  scale: { x: number; y: number; px: number; metres: number };
}

const pathOf = (rings: readonly XY[][]): string => rings.filter((r) => r.length >= 2).map((r) => `M${r.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`).join('');

export function planGeometry(input: PlanInput, width: number, height: number): PlanGeometry | null {
  if (input.plot.length < 3) return null;
  const proj = makeProjection(bboxCentre(input.plot));
  const ringM = input.plot.map(proj.toXY);
  const phi = input.refEdge === null ? 0 : roadDownRotation(ringM, input.refEdge);
  const toM = (p: LngLat): XY => rotate(proj.toXY(p), phi);
  const ring = ringM.map((p) => rotate(p, phi));
  // Leave room for edge labels all round and the north arrow and scale bar at the bottom.
  const pad = { top: 58, right: 40, bottom: 44, left: 40 };
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const s = Math.min((width - pad.left - pad.right) / Math.max(1, maxX - minX), (height - pad.top - pad.bottom) / Math.max(1, maxY - minY));
  const ox = pad.left + ((width - pad.left - pad.right) - (maxX - minX) * s) / 2;
  const oy = pad.top + ((height - pad.top - pad.bottom) - (maxY - minY) * s) / 2;
  const px = (p: XY): XY => [ox + (p[0] - minX) * s, oy + (maxY - p[1]) * s];
  const ringPx = ring.map(px);
  const multi = (m: LngLatMulti): XY[][] => m.flatMap((poly) => poly.map((r) => r.map((q) => px(toM(q)))));

  const centre: XY = [ringPx.reduce((a, p) => a + p[0], 0) / ringPx.length, ringPx.reduce((a, p) => a + p[1], 0) / ringPx.length];
  const labels: PlanLabel[] = [];
  const roadEdges: string[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ringPx[i];
    const b = ringPx[(i + 1) % n];
    const e = input.edges[i];
    if (!e) continue;
    const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // Outward in screen space: away from the outline's centre.
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    if ((mid[0] - centre[0]) * nx + (mid[1] - centre[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    labels.push({ x: mid[0] + nx * 12, y: mid[1] + ny * 12, text: `${fmt2(e.length)} m`, angle, kind: 'edge' });
    if (e.kind === 'road') {
      roadEdges.push(`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
      const road = [e.roadName ?? 'Road', e.width === null ? null : `${fmt1(e.width)} m`].filter(Boolean).join(', ');
      labels.push({ x: mid[0] + nx * 26, y: mid[1] + ny * 26, text: road, angle, kind: 'road' });
    }
  }
  const metres = scaleBarLength(s, Math.min(120, width * 0.3));
  return {
    width,
    height,
    outline: pathOf([ringPx]),
    roadEdges,
    setbacks: pathOf(multi(input.setbacks)),
    plate: pathOf(multi(input.groundPlate)),
    labels,
    north: { x: width - 22, y: 24, angle: northAngleDeg(phi) },
    scale: { x: 12, y: 40, px: metres * s, metres },
  };
}

/** Plan input from a result for one design, or null when there is no plot. */
export function planInput(result: EngineResult, design: Design | null): PlanInput | null {
  if (!result.plot || result.input.plot.length < 3) return null;
  const track = design && result.tracks ? result.tracks[design.track] : null;
  const ref = referenceRoad(result, track);
  const attr = design ? (result.attributionByTrack?.[design.track] ?? (result.attribution?.track === design.track ? result.attribution : null)) : null;
  return {
    plot: result.input.plot,
    edges: result.plot.edges.map((e) => ({ kind: e.kind, length: e.length, roadName: e.roadName, width: e.width })),
    refEdge: ref ? ref.edge : null,
    setbacks: attr?.setback ?? [],
    groundPlate: design?.available ? (design.floors[0]?.polygons ?? []) : [],
  };
}

// ---------------------------------------------------------------- section

export interface SectionInput {
  plot: readonly LngLat[];
  /** The road edge the section is cut across. */
  refEdge: number;
  roadWidth: number;
  /** Setback of the reference edge on this design's track, m. */
  setback: number;
  /** Allowed height at the setback line for this road, before the roof allowance, m. */
  heightAtSetback: number;
  floors: readonly { base: number; top: number; polygons: LngLatMulti }[];
  roofDeck: number;
  withRoof: number;
}

export interface SectionMetres {
  /** Distance of the far side of the road from the road edge, outward, m (where the 2 to 1 line starts). */
  farOffset: number;
  /** Per floor: nearest and farthest distance from the road edge into the plot, m. */
  floors: { near: number; far: number; base: number; top: number }[];
  /** Depth of the plot from the road edge, m. */
  depth: number;
}

/** Distances measured on the axis square to the reference edge; positive into the plot. */
export function sectionMetres(input: SectionInput): SectionMetres {
  const proj = makeProjection(bboxCentre(input.plot));
  const ring = input.plot.map(proj.toXY);
  const a = ring[input.refEdge];
  const n = outwardNormal(ring, input.refEdge);
  const into = (p: XY) => -((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]);
  const floors = input.floors
    .map((f) => {
      const ds = f.polygons.flatMap((poly) => (poly[0] ?? []).map((q) => into(proj.toXY(q))));
      return ds.length ? { near: Math.min(...ds), far: Math.max(...ds), base: f.base, top: f.top } : null;
    })
    .filter((f): f is SectionMetres['floors'][number] => f !== null);
  return { farOffset: input.heightAtSetback / 2 - input.setback, floors, depth: Math.max(0, ...ring.map(into)) };
}

export interface SectionLabel {
  x: number;
  y: number;
  text: string;
  anchor: 'start' | 'end' | 'middle';
  tone: 'slope' | 'road' | 'ink' | 'muted';
}

export interface SectionGeometry {
  width: number;
  height: number;
  groundY: number;
  road: { x0: number; x1: number };
  plotEdgeX: number;
  setbackX: number;
  slope: { x1: number; y1: number; x2: number; y2: number };
  floors: { x: number; y: number; w: number; h: number }[];
  limitMark: { x: number; y: number };
  /** Thin lines from a height to its label. */
  leaders: { x1: number; y1: number; x2: number; y2: number }[];
  labels: SectionLabel[];
  scale: { x: number; y: number; px: number; metres: number };
}

/** Pushes labels in one column apart so none overlap; keeps their order. */
export function spreadLabels(ys: readonly number[], gap: number, min: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((p, q) => p.y - q.y);
  const out = new Array<number>(ys.length);
  let last = -Infinity;
  for (const o of order) {
    const y = Math.max(o.y, last + gap, min);
    out[o.i] = y;
    last = y;
  }
  return out;
}

/** Width kept on the right for the height labels, px. */
export const SECTION_GUTTER = 108;

export function sectionGeometry(input: SectionInput, width: number, maxHeight: number, roadLabel: string): SectionGeometry {
  const m = sectionMetres(input);
  const far = Math.max(input.roadWidth, m.farOffset);
  const right = Math.max(m.depth, ...m.floors.map((f) => f.far), input.setback + 1);
  const topZ = Math.max(input.withRoof, input.heightAtSetback) * 1.08;
  const pad = { left: 8, right: 8, top: 16, bottom: 46 };
  const spanX = far + right + 2;
  const s = Math.min((width - pad.left - pad.right - SECTION_GUTTER) / spanX, (maxHeight - pad.top - pad.bottom) / topZ);
  // Centre the drawing and its label column across the width.
  const left = pad.left + Math.max(0, (width - pad.left - pad.right - SECTION_GUTTER - spanX * s) / 2);
  const height = Math.round(pad.top + topZ * s + pad.bottom);
  const groundY = pad.top + topZ * s;
  const X = (d: number) => left + (far + 1 + d) * s;
  const Y = (z: number) => groundY - z * s;
  // The 2 to 1 line from the far side, drawn until it leaves the top of the drawing.
  const zEnd = Math.min(topZ, 2 * (right + m.farOffset + 1));
  const dEnd = zEnd / 2 - m.farOffset;
  const floors = m.floors.map((f) => ({ x: X(f.near), y: Y(f.top), w: Math.max(1, (f.far - f.near) * s), h: Math.max(1, (f.top - f.base) * s) }));
  const designRight = floors.length ? Math.max(...floors.map((f) => f.x + f.w)) : X(right);
  const topFloor = m.floors.length ? m.floors.reduce((a, b) => (b.top > a.top ? b : a)) : null;
  const roofX = topFloor ? X(topFloor.far) : designRight;
  // Height labels in a column right of the drawing, spread so they never overlap, each with a leader.
  const colX = X(right + 1) + 8;
  const heights: { z: number; fromX: number; text: string; tone: SectionLabel['tone'] }[] = [
    { z: input.heightAtSetback, fromX: X(input.setback), text: `Limit ${fmt1(input.heightAtSetback)} m`, tone: 'slope' },
    { z: input.roofDeck, fromX: roofX, text: `Roof deck ${fmt1(input.roofDeck)} m`, tone: 'ink' },
    { z: input.withRoof, fromX: roofX, text: `With roof ${fmt1(input.withRoof)} m`, tone: 'muted' },
  ];
  const ys = spreadLabels(heights.map((h) => Y(h.z) + 4), 15, 12);
  const labels: SectionLabel[] = heights.map((h, i) => ({ x: colX + 4, y: ys[i], text: h.text, anchor: 'start', tone: h.tone }));
  const leaders = heights.map((h, i) => ({ x1: h.fromX, y1: Y(h.z), x2: colX, y2: ys[i] - 4 }));
  labels.push({ x: X(-far), y: groundY + 18, text: roadLabel, anchor: 'start', tone: 'road' });
  labels.push({ x: X(-m.farOffset), y: groundY + 34, text: 'Far side', anchor: 'start', tone: 'muted' });
  const metres = scaleBarLength(s, 70);
  return {
    width,
    height,
    groundY,
    road: { x0: X(-input.roadWidth), x1: X(0) },
    plotEdgeX: X(0),
    setbackX: X(input.setback),
    slope: { x1: X(-m.farOffset), y1: Y(0), x2: X(dEnd), y2: Y(zEnd) },
    floors,
    limitMark: { x: X(input.setback), y: Y(input.heightAtSetback) },
    leaders,
    labels,
    scale: { x: width - pad.right - metres * s, y: groundY + 34, px: metres * s, metres },
  };
}

/** Section input from a result for one design, or null when it cannot be drawn (no road, no design). */
export function sectionInput(result: EngineResult, design: Design | null): { input: SectionInput; roadLabel: string } | null {
  if (!design || !design.available || !result.plot || !result.tracks) return null;
  const track = result.tracks[design.track];
  const ref = referenceRoad(result, track);
  if (!ref) return null;
  const h = track.heightAtSetbackLine.find((x) => x.roadKey === ref.roadKey) ?? track.heightAtSetbackLine[0];
  const setback = track.setbacks.find((x) => x.edgeIndex === ref.edge)?.distance;
  if (!h || setback === undefined) return null;
  return {
    input: {
      plot: result.input.plot,
      refEdge: ref.edge,
      roadWidth: ref.width,
      setback,
      heightAtSetback: h.height,
      floors: design.floors,
      roofDeck: design.height.roofDeck,
      withRoof: design.height.withRoof,
    },
    roadLabel: `${ref.name ? `${ref.name}, ` : 'Road, '}${fmt1(ref.width)} m`,
  };
}

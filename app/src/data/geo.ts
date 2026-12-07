// Local flat projection in metres and small planar helpers (SPEC 5 and 15.B).
// The projection uses the WGS84 ellipsoid's two radii of curvature at the origin,
// not a sphere: a sphere is about 0.5% off north-south at Bangkok's latitude.

import type { LngLat } from '../types';

/** A point in metres on the local flat projection: x east, y north. */
export type XY = [number, number];

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const RAD = Math.PI / 180;

/** Meridional (north-south) and prime-vertical (east-west) radii of curvature at a latitude, in metres. */
export function radiiAt(lat: number): { meridian: number; primeVertical: number } {
  const s = Math.sin(lat * RAD);
  const w = 1 - WGS84_E2 * s * s;
  return {
    meridian: (WGS84_A * (1 - WGS84_E2)) / (w * Math.sqrt(w)),
    primeVertical: WGS84_A / Math.sqrt(w),
  };
}

export interface Projection {
  origin: LngLat;
  toXY(p: LngLat): XY;
  toLngLat(p: XY): LngLat;
}

/** Equirectangular projection centred on `origin`, scaled by the ellipsoid's radii there. */
export function makeProjection(origin: LngLat): Projection {
  const { meridian, primeVertical } = radiiAt(origin[1]);
  const mPerDegLat = meridian * RAD;
  const mPerDegLng = primeVertical * Math.cos(origin[1] * RAD) * RAD;
  return {
    origin,
    toXY: (p) => [(p[0] - origin[0]) * mPerDegLng, (p[1] - origin[1]) * mPerDegLat],
    toLngLat: (p) => [origin[0] + p[0] / mPerDegLng, origin[1] + p[1] / mPerDegLat],
  };
}

/** Centre of the bounding box of some points. */
export function bboxCentre(points: readonly LngLat[]): LngLat {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

/** Signed shoelace area of a ring (not closed); positive when counter-clockwise. */
export function signedArea(ring: readonly XY[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Planar area in square metres of a lon/lat ring, projected about its own centre. */
export function lngLatArea(ring: readonly LngLat[]): number {
  if (ring.length < 3) return 0;
  const proj = makeProjection(bboxCentre(ring));
  return Math.abs(signedArea(ring.map(proj.toXY)));
}

export function distance(a: XY, b: XY): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Shortest distance from p to the segment a-b. */
export function pointSegmentDistance(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Angle in degrees between two undirected lines given by direction vectors, 0 to 90. */
export function lineAngle(u: XY, v: XY): number {
  const lu = Math.hypot(u[0], u[1]);
  const lv = Math.hypot(v[0], v[1]);
  if (lu === 0 || lv === 0) return 90;
  const c = Math.min(1, Math.abs(u[0] * v[0] + u[1] * v[1]) / (lu * lv));
  return Math.acos(c) / RAD;
}

function orient(a: XY, b: XY, c: XY): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** True when segments a-b and c-d cross at a point interior to both. */
export function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/** True when a closed ring's edges cross each other (adjacent edges excluded). */
export function ringSelfCrosses(ring: readonly XY[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, ring[j], ring[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Even-odd point in ring test; works on lon/lat or metres alike. */
export function pointInRing(p: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

// Local flat projection on the WGS84 ellipsoid (SPEC 15.B): east-west scale from the prime-vertical
// radius N times cos(latitude), north-south scale from the meridional radius M, both at the origin.
// The map is affine in longitude and latitude, so containment tests give the same answer in either frame.

import type { LngLat } from '../types';
import type { Pt } from './geom';

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

export interface Projection {
  origin: LngLat;
  /** Metres per degree of longitude and latitude at the origin. */
  kx: number;
  ky: number;
  toLocal(p: LngLat): Pt;
  toLngLat(p: Pt): LngLat;
}

export function makeProjection(origin: LngLat): Projection {
  const phi = origin[1] * DEG;
  const s = Math.sin(phi);
  const w = Math.sqrt(1 - E2 * s * s);
  const nRadius = WGS84_A / w;
  const mRadius = (WGS84_A * (1 - E2)) / (w * w * w);
  const kx = nRadius * Math.cos(phi) * DEG;
  const ky = mRadius * DEG;
  return {
    origin,
    kx,
    ky,
    toLocal: (p) => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * ky],
    toLngLat: (p) => [origin[0] + p[0] / kx, origin[1] + p[1] / ky],
  };
}

/** Origin for a plot: the mean of its corners. */
export function plotOrigin(corners: LngLat[]): LngLat {
  let x = 0;
  let y = 0;
  for (const c of corners) {
    x += c[0];
    y += c[1];
  }
  return [x / corners.length, y / corners.length];
}

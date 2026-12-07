// The local projection against independent geodesy: Vincenty's direct and inverse formulae on WGS84
// (implemented here, not in the engine), and a plot laid out by geodesic distances and bearings.

import { describe, expect, it } from 'vitest';
import type { LngLat } from '../../types';
import { evaluate } from '../evaluate';
import { dist, ringSignedArea } from '../geom';
import { makeProjection } from '../project';
import { SITE, neighbour, road } from './kit';

const A = 6378137;
const F = 1 / 298.257223563;
const B = A * (1 - F);
const RAD = Math.PI / 180;

function vincentyInverse(p: LngLat, q: LngLat): number {
  const L = (q[0] - p[0]) * RAD;
  const U1 = Math.atan((1 - F) * Math.tan(p[1] * RAD));
  const U2 = Math.atan((1 - F) * Math.tan(q[1] * RAD));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);
  let lambda = L;
  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let cos2Alpha = 0;
  let cos2SigmaM = 0;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda);
    const cosL = Math.cos(lambda);
    sinSigma = Math.hypot(cosU2 * sinL, cosU1 * sinU2 - sinU1 * cosU2 * cosL);
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinL) / sinSigma;
    cos2Alpha = 1 - sinAlpha * sinAlpha;
    cos2SigmaM = cosSigma - (2 * sinU1 * sinU2) / cos2Alpha;
    const C = (F / 16) * cos2Alpha * (4 + F * (4 - 3 * cos2Alpha));
    const prev = lambda;
    lambda = L + (1 - C) * F * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    if (Math.abs(lambda - prev) < 1e-13) break;
  }
  const u2 = (cos2Alpha * (A * A - B * B)) / (B * B);
  const AA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const BB = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dSigma = BB * sinSigma * (cos2SigmaM + (BB / 4) * (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) - (BB / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
  return B * AA * (sigma - dSigma);
}

function vincentyDirect(p: LngLat, bearingDeg: number, s: number): LngLat {
  const a1 = bearingDeg * RAD;
  const tanU1 = (1 - F) * Math.tan(p[1] * RAD);
  const cosU1 = 1 / Math.sqrt(1 + tanU1 * tanU1);
  const sinU1 = tanU1 * cosU1;
  const sigma1 = Math.atan2(tanU1, Math.cos(a1));
  const sinAlpha = cosU1 * Math.sin(a1);
  const cos2Alpha = 1 - sinAlpha * sinAlpha;
  const u2 = (cos2Alpha * (A * A - B * B)) / (B * B);
  const AA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const BB = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  let sigma = s / (B * AA);
  let cos2SigmaM = 0;
  for (let i = 0; i < 200; i++) {
    cos2SigmaM = Math.cos(2 * sigma1 + sigma);
    const sinS = Math.sin(sigma);
    const cosS = Math.cos(sigma);
    const dSigma = BB * sinS * (cos2SigmaM + (BB / 4) * (cosS * (-1 + 2 * cos2SigmaM * cos2SigmaM) - (BB / 6) * cos2SigmaM * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
    const prev = sigma;
    sigma = s / (B * AA) + dSigma;
    if (Math.abs(sigma - prev) < 1e-13) break;
  }
  const sinS = Math.sin(sigma);
  const cosS = Math.cos(sigma);
  const x = sinU1 * sinS - cosU1 * cosS * Math.cos(a1);
  const lat = Math.atan2(sinU1 * cosS + cosU1 * sinS * Math.cos(a1), (1 - F) * Math.hypot(sinAlpha, x));
  const lambda = Math.atan2(sinS * Math.sin(a1), cosU1 * cosS - sinU1 * sinS * Math.cos(a1));
  const C = (F / 16) * cos2Alpha * (4 + F * (4 - 3 * cos2Alpha));
  const L = lambda - (1 - C) * F * sinAlpha * (sigma + C * sinS * (cos2SigmaM + C * cosS * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
  return [p[0] + L / RAD, lat / RAD];
}

describe('ellipsoid projection (SPEC 15.B, finding 11)', () => {
  const origin: LngLat = [100.5745, 13.732];
  const proj = makeProjection(origin);

  it('distances within 1 cm over 500 m in every direction, against Vincenty', () => {
    for (const bearing of [0, 30, 45, 90, 135, 180, 225, 270, 315]) {
      const a = vincentyDirect(origin, bearing, 250);
      const b = vincentyDirect(origin, (bearing + 180) % 360, 250);
      const geo = vincentyInverse(a, b);
      expect(geo).toBeCloseTo(500, 6);
      expect(Math.abs(dist(proj.toLocal(a), proj.toLocal(b)) - geo)).toBeLessThan(0.01);
    }
  });

  it('a spherical equirectangular projection would be off by metres north-south (the error the review found)', () => {
    const a = vincentyDirect(origin, 0, 250);
    const b = vincentyDirect(origin, 180, 250);
    const sphere = (b[1] - a[1]) * RAD * 6371000;
    expect(Math.abs(Math.abs(sphere) - 500)).toBeGreaterThan(1);
  });

  it('a 1,600 sq m square laid out by geodesic distances reads 1,600 sq m', () => {
    const c0: LngLat = [100.5745, 13.732];
    const c1 = vincentyDirect(c0, 90, 40);
    const c2 = vincentyDirect(c1, 0, 40);
    const c3 = vincentyDirect(c0, 0, 40);
    const pts = [c0, c1, c2, c3];
    const p2 = makeProjection([(c0[0] + c2[0]) / 2, (c0[1] + c2[1]) / 2]);
    expect(Math.abs(ringSignedArea(pts.map(p2.toLocal)) - 1600)).toBeLessThan(0.05);
    const r = evaluate(
      { plot: pts, edges: [road(12), neighbour(), neighbour(), neighbour()], buildingType: 'condo', floorHeight: 3.2, roofAllowance: 1.2, bonusPct: 0, bonusRoute: 'none', sellableShare: 0.75, countParking: true, fireLanePlanted: false, avgUnit: 60 },
      SITE,
    );
    expect(r.plot?.area).toBe(1600);
    expect([12799, 12800]).toContain(r.tracks?.tower.cap);
  });

  it('round trip through longitude and latitude is exact to a millimetre', () => {
    const p: [number, number] = [123.456, -78.9];
    const q = proj.toLocal(proj.toLngLat(p));
    expect(dist(p, q)).toBeLessThan(1e-6);
  });
});

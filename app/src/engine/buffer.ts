// Buffers built from simple parts: a rectangle along each segment, and at each vertex only the circular
// sector the rectangles leave open (a full disk where the line ends or the radii differ). The union of the
// parts equals the union of capsules (segment ⊕ disk). Arcs are circumscribed, stepping at most
// 360/MODEL.circleSegments degrees, so every point within r is covered (subtracting a buffer never leaves a
// point closer than r) and the area excess is under 0.1%.

import { MODEL } from '../rules';
import { add, cross, dist, dot, leftNormal, mul, rightNormal, sub, unit } from './geom';
import type { MPoly, Poly, Pt, Ring } from './geom';

const N = MODEL.circleSegments;
function unitDisk(n: number): Pt[] {
  const k = 1 / Math.cos(Math.PI / n);
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
}
const UNIT_DISK = unitDisk(N);

/** Circumscribed regular polygon around a circle, counter-clockwise. */
export function disk(c: Pt, r: number): Ring {
  return UNIT_DISK.map((u) => [c[0] + u[0] * r, c[1] + u[1] * r]);
}

/**
 * Circumscribed circular sector at c of radius r, turning counter-clockwise from unit vector `from` to unit
 * vector `to` (both ends exactly on the circle, so it meets the neighbouring rectangles without a gap).
 */
function sectorSteps(from: Pt, to: Pt): { phi: number; k: number } {
  let phi = Math.atan2(cross(from, to), dot(from, to));
  if (phi <= 0) phi += 2 * Math.PI;
  return { phi, k: Math.max(1, Math.ceil(phi / ((2 * Math.PI) / N))) };
}

/** Area of sector(c, r, from, to): k kites of r² tan(delta / 2). */
export function sectorArea(r: number, from: Pt, to: Pt): number {
  const { phi, k } = sectorSteps(from, to);
  return k * r * r * Math.tan(phi / k / 2);
}

export function sector(c: Pt, r: number, from: Pt, to: Pt): Ring {
  const { phi, k } = sectorSteps(from, to);
  const delta = phi / k;
  const R = r / Math.cos(delta / 2);
  const a0 = Math.atan2(from[1], from[0]);
  const out: Ring = [c, add(c, mul(from, r))];
  for (let j = 1; j <= k; j++) {
    const a = a0 + (j - 0.5) * delta;
    out.push([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]);
  }
  out.push(add(c, mul(to, r)));
  return out;
}

/** Rectangle covering every point within r of segment ab whose foot lies on ab (both sides). */
export function segRect(a: Pt, b: Pt, r: number): Ring | null {
  const d = unit(sub(b, a));
  if (dist(a, b) < 1e-9 || r <= 0) return null;
  const n = leftNormal(d);
  return [add(a, mul(n, -r)), add(b, mul(n, -r)), add(b, mul(n, r)), add(a, mul(n, r))];
}

/** Rectangle on the right (outward) side of ab only, width r. */
export function outerRect(a: Pt, b: Pt, r: number): Ring | null {
  if (dist(a, b) < 1e-9 || r <= 0) return null;
  const o = rightNormal(unit(sub(b, a)));
  return [a, add(a, mul(o, r)), add(b, mul(o, r)), b].reverse();
}

export interface Bbox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function nearBox(p: Pt, r: number, box: Bbox | null): boolean {
  if (!box) return true;
  const dx = Math.max(box.minX - p[0], 0, p[0] - box.maxX);
  const dy = Math.max(box.minY - p[1], 0, p[1] - box.maxY);
  return Math.hypot(dx, dy) < r;
}

function segNearBox(a: Pt, b: Pt, r: number, box: Bbox | null): boolean {
  if (!box) return true;
  const lo: Pt = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  const hi: Pt = [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  return !(lo[0] > box.maxX + r || hi[0] < box.minX - r || lo[1] > box.maxY + r || hi[1] < box.minY - r);
}

/**
 * Buffer of an open polyline by r, as parts (not unioned). Disks only at the two ends and at vertices
 * where the line turns; parts farther than r from the box (when given) are skipped.
 */
export function polylineBufferParts(pts: Pt[], r: number, box: Bbox | null): MPoly {
  const out: MPoly = [];
  if (r <= 0 || pts.length < 2) return out;
  for (let i = 0; i + 1 < pts.length; i++) {
    if (!segNearBox(pts[i], pts[i + 1], r, box)) continue;
    const rect = segRect(pts[i], pts[i + 1], r);
    if (rect) out.push([rect]);
  }
  const last = pts.length - 1;
  for (let i = 0; i <= last; i++) {
    if (!nearBox(pts[i], r, box)) continue;
    if (i === 0 || i === last) {
      // End cap: the half disk beyond the end.
      const d = i === 0 ? unit(sub(pts[1], pts[0])) : unit(sub(pts[last], pts[last - 1]));
      out.push([i === 0 ? sector(pts[i], r, leftNormal(d), rightNormal(d)) : sector(pts[i], r, rightNormal(d), leftNormal(d))]);
      continue;
    }
    const d1 = unit(sub(pts[i], pts[i - 1]));
    const d2 = unit(sub(pts[i + 1], pts[i]));
    const c = cross(d1, d2);
    if (Math.abs(c) <= 1e-12 && dot(d1, d2) > 0) continue;
    // The rectangles leave a gap on the outer side of the turn.
    if (Math.abs(c) <= 1e-12) out.push([disk(pts[i], r)]);
    else out.push([c > 0 ? sector(pts[i], r, rightNormal(d1), rightNormal(d2)) : sector(pts[i], r, leftNormal(d2), leftNormal(d1))]);
  }
  return out;
}

/** Parts that grow a polygon outward by r with round corners (Minkowski sum with the disk): rects and convex-vertex disks. */
export function roundGrowParts(p: Poly, r: number): MPoly {
  const out: MPoly = [];
  for (const ring of p) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const rect = outerRect(a, b, r);
      if (rect) out.push([rect]);
      const prev = ring[(i + n - 1) % n];
      if (cross(sub(a, prev), sub(b, a)) > 0 && dist(a, prev) > 1e-9 && dist(a, b) > 1e-9) {
        out.push([sector(a, r, rightNormal(unit(sub(a, prev))), rightNormal(unit(sub(b, a))))]);
      }
    }
  }
  return out;
}

/** Parts whose union with the polygon removes everything within r of its boundary (erosion): rects and reflex-vertex disks (coarse). */
export function erodeParts(p: Poly, r: number): MPoly {
  const out: MPoly = [];
  for (const ring of p) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      // Only the inner side matters: the parts are subtracted from the polygon.
      if (dist(a, b) > 1e-9) {
        const nIn = leftNormal(unit(sub(b, a)));
        out.push([[a, b, add(b, mul(nIn, r)), add(a, mul(nIn, r))]]);
      }
      const prev = ring[(i + n - 1) % n];
      if (cross(sub(a, prev), sub(b, a)) < 0 && dist(a, prev) > 1e-9 && dist(a, b) > 1e-9) {
        out.push([sector(a, r, leftNormal(unit(sub(b, a))), leftNormal(unit(sub(a, prev))))]);
      }
    }
  }
  return out;
}

/** Parts that grow a polygon outward by r with mitred corners (bevelled past MODEL.miterLimit). */
export function miterGrowParts(p: Poly, r: number): MPoly {
  const out: MPoly = [];
  for (const ring of p) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const rect = outerRect(a, b, r);
      if (rect) out.push([rect]);
      const prev = ring[(i + n - 1) % n];
      const d1 = unit(sub(a, prev));
      const d2 = unit(sub(b, a));
      if (cross(d1, d2) > 1e-12) {
        const o1 = rightNormal(d1);
        const o2 = rightNormal(d2);
        const p1 = add(a, mul(o1, r));
        const p2 = add(a, mul(o2, r));
        const denom = 1 + dot(o1, o2);
        const m = add(a, mul(add(o1, o2), r / Math.max(denom, 1e-12)));
        const quad: Ring = dist(m, a) <= MODEL.miterLimit * r ? [a, p2, m, p1] : [a, p2, p1];
        out.push([quad]);
      }
    }
  }
  return out;
}

// Planar geometry in local metres. Rings are open (the first point is not repeated).
// Outer rings run counter-clockwise, holes clockwise, so the interior is always on the left.

export type Pt = [number, number];
export type Ring = Pt[];
export type Poly = Ring[];
export type MPoly = Poly[];

export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
export const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
export const len = (a: Pt): number => Math.hypot(a[0], a[1]);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const unit = (a: Pt): Pt => {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l] : [0, 0];
};
/** Left normal: for a counter-clockwise ring this points into the interior. */
export const leftNormal = (d: Pt): Pt => [-d[1], d[0]];
/** Right normal: for a counter-clockwise ring this points outward. */
export const rightNormal = (d: Pt): Pt => [d[1], -d[0]];

export function ringSignedArea(r: Ring): number {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i];
    const b = r[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export const polyArea = (p: Poly): number => p.reduce((s, r) => s + ringSignedArea(r), 0);
export const mpolyArea = (m: MPoly): number => m.reduce((s, p) => s + polyArea(p), 0);

export function ringPerimeter(r: Ring): number {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) s += dist(r[i], r[(i + 1) % n]);
  return s;
}


export function ringCentroid(r: Ring): Pt {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i];
    const q = r[(i + 1) % n];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-12) {
    const s = r.reduce<Pt>((acc, p) => add(acc, p), [0, 0]);
    return mul(s, 1 / Math.max(1, r.length));
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Orient a polygon: outer counter-clockwise, holes clockwise. */
export function orientPoly(p: Poly): Poly {
  return p.map((r, i) => {
    const ccw = ringSignedArea(r) > 0;
    const wantCcw = i === 0;
    return ccw === wantCcw ? r : r.slice().reverse();
  });
}

/** Even-odd point in polygon over all rings. */
export function pointInRing(pt: Pt, r: Ring): boolean {
  let inside = false;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const a = r[i];
    const b = r[j];
    if (a[1] > pt[1] !== b[1] > pt[1]) {
      const x = ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0];
      if (pt[0] < x) inside = !inside;
    }
  }
  return inside;
}

export function pointInPoly(pt: Pt, p: Poly): boolean {
  if (p.length === 0 || !pointInRing(pt, p[0])) return false;
  for (let i = 1; i < p.length; i++) if (pointInRing(pt, p[i])) return false;
  return true;
}

/** A point strictly inside the polygon: midpoint of the widest interior span on a horizontal scanline. */
export function interiorPoint(p: Poly): Pt {
  const outer = p[0];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const q of outer) {
    minY = Math.min(minY, q[1]);
    maxY = Math.max(maxY, q[1]);
  }
  let best: Pt = ringCentroid(outer);
  let bestW = -1;
  for (const f of [0.5, 0.37, 0.63, 0.21, 0.79]) {
    const y = minY + (maxY - minY) * f;
    const xs: number[] = [];
    for (const r of p) {
      for (let i = 0, n = r.length; i < n; i++) {
        const a = r[i];
        const b = r[(i + 1) % n];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    }
    xs.sort((u, v) => u - v);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const w = xs[i + 1] - xs[i];
      if (w > bestW) {
        bestW = w;
        best = [(xs[i] + xs[i + 1]) / 2, y];
      }
    }
    if (bestW > 0) break;
  }
  return best;
}

export function pointSegDist(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, add(a, mul(ab, t)));
}

/** Proper or touching intersection of two closed segments. */
export function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(sub(b, a), sub(c, a));
  const d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c));
  const d4 = cross(sub(d, c), sub(b, c));
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (p: Pt, q: Pt, r: Pt, v: number): boolean =>
    v === 0 && Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return on(a, b, c, d1) || on(a, b, d, d2) || on(c, d, a, d3) || on(c, d, b, d4);
}

export function segSegDist(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b));
}

export interface Seg {
  a: Pt;
  b: Pt;
}

export function ringSegs(r: Ring): Seg[] {
  return r.map((a, i) => ({ a, b: r[(i + 1) % r.length] }));
}

export const polySegs = (p: Poly): Seg[] => p.flatMap(ringSegs);
export const mpolySegs = (m: MPoly): Seg[] => m.flatMap(polySegs);

/** Smallest distance between two sets of segments (0 if any cross). Pairs whose boxes are already farther apart than the best so far are skipped. */
export function segSetDist(s1: Seg[], s2: Seg[]): number {
  const box = (s: Seg): [number, number, number, number] => [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])];
  const b2 = s2.map(box);
  let best = Infinity;
  for (const u of s1) {
    const bu = box(u);
    for (let j = 0; j < s2.length; j++) {
      const bv = b2[j];
      const dx = Math.max(bv[0] - bu[2], bu[0] - bv[2], 0);
      const dy = Math.max(bv[1] - bu[3], bu[1] - bv[3], 0);
      if (dx * dx + dy * dy >= best * best) continue;
      const v = s2[j];
      const d = segSegDist(u.a, u.b, v.a, v.b);
      if (d < best) best = d;
      if (best === 0) return 0;
    }
  }
  return best;
}

/** Keep the part of a ring where dot(n, p) <= c (Sutherland-Hodgman). Signed area of the result is exact even for concave rings. */
export function clipRingHalfPlane(r: Ring, n: Pt, c: number): Ring {
  const out: Ring = [];
  const m = r.length;
  for (let i = 0; i < m; i++) {
    const p = r[i];
    const q = r[(i + 1) % m];
    const fp = dot(n, p) - c;
    const fq = dot(n, q) - c;
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Area of polygon ∩ { p : dot(n, p) <= c }. */
export function areaHalfPlane(p: Poly, n: Pt, c: number): number {
  let s = 0;
  for (const r of p) {
    const cr = clipRingHalfPlane(r, n, c);
    if (cr.length >= 3) s += ringSignedArea(cr);
  }
  return s;
}

export function isConvexRing(r: Ring): boolean {
  const n = r.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = r[(i + n - 1) % n];
    const b = r[i];
    const c = r[(i + 1) % n];
    const cr = cross(sub(b, a), sub(c, b));
    if (cr < -1e-9 * (dist(a, b) * dist(b, c) + 1e-12)) return false;
  }
  return true;
}

export const isConvexPoly = (p: Poly): boolean => p.length === 1 && isConvexRing(p[0]);

/** Intersection of a convex ring with a convex ring (both counter-clockwise). */
export function clipConvex(subject: Ring, clip: Ring): Ring {
  let out = subject;
  for (let i = 0, n = clip.length; i < n && out.length > 0; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % n];
    const nrm = rightNormal(unit(sub(b, a)));
    out = clipRingHalfPlane(out, nrm, dot(nrm, a));
  }
  return out;
}

/** Erosion of a convex counter-clockwise ring by d: intersection of its edges' half-planes moved inward by d. */
export function erodeConvex(r: Ring, d: number): Ring {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of r) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  let out: Ring = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  for (let i = 0, n = r.length; i < n && out.length > 0; i++) {
    const a = r[i];
    const b = r[(i + 1) % n];
    if (dist(a, b) < 1e-12) continue;
    const nrm = rightNormal(unit(sub(b, a)));
    out = clipRingHalfPlane(out, nrm, dot(nrm, a) - d);
  }
  return out.length >= 3 && ringSignedArea(out) > 1e-9 ? out : [];
}

/** Convex hull (Andrew's monotone chain), counter-clockwise. */
export function convexHull(pts: Pt[]): Ring {
  const s = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (s.length < 3) return s;
  const lower: Pt[] = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(p, lower[lower.length - 2])) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(p, upper[upper.length - 2])) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function bboxOf(pts: Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  return { minX, minY, maxX, maxY };
}

/** Extent of a set of points along a unit direction. */
export function extentAlong(pts: Pt[], u: Pt): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const t = dot(p, u);
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  return pts.length ? hi - lo : 0;
}

export const polyPoints = (p: Poly): Pt[] => p.flat();
export const mpolyPoints = (m: MPoly): Pt[] => m.flat(2);

/** Douglas-Peucker simplification of a closed ring (keeps at least 3 points). */
export function simplifyRing(r: Ring, tol: number): Ring {
  const n = r.length;
  if (n <= 4) return r;
  // Split at the vertex farthest from vertex 0 so both halves are open chains.
  let far = 1;
  for (let i = 1; i < n; i++) if (dist(r[i], r[0]) > dist(r[far], r[0])) far = i;
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = true;
  keep[far] = true;
  const stack: [number, number][] = [
    [0, far],
    [far, n],
  ];
  while (stack.length) {
    const [i, j] = stack.pop() as [number, number];
    const a = r[i];
    const b = r[j % n];
    let best = -1;
    let bestD = tol;
    for (let k = i + 1; k < j; k++) {
      const d = pointSegDist(r[k], a, b);
      if (d > bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) {
      keep[best] = true;
      stack.push([i, best], [best, j]);
    }
  }
  const out = r.filter((_, i) => keep[i]);
  return out.length >= 3 ? out : r;
}

/** Scale a polygon about a centre. */
export function scalePoly(p: Poly, c: Pt, k: number): Poly {
  return p.map((r) => r.map((q) => add(c, mul(sub(q, c), k))));
}

// Plate clean-up (SPEC 15.E.4): drop tiny pieces, open every plate so no part is narrower than
// twice the opening radius, pick and follow pieces.
//
// Interpretation, logged: "inset 4 m, then grow 4 m" is done with a round inset (exact erosion) and a
// mitred growth, so square corners survive and a convex plate wider than 8 m is returned unchanged.
// A round growth would round every corner by 4 m, which no hand check could reproduce.

import { MODEL } from '../rules';
import { erodeParts, miterGrowParts } from './buffer';
import { difference as pcDifference, intersect as pcIntersect } from './clip';
import { difference, intersect, union } from './clipper';
import { erodeConvex, interiorPoint, isConvexPoly, pointInPoly, polyArea, simplifyRing } from './geom';
import type { MPoly, Poly } from './geom';

export function dropSmall(m: MPoly): MPoly {
  return m.filter((p) => polyArea(p) >= MODEL.minPieceArea);
}

const simplify = (p: Poly): Poly => p.map((r) => simplifyRing(r, MODEL.simplifyTolerance));

/** Erosion by r: points at least r inside (non-convex plates: simplified first, then cut back to the plate). */
export function erode(p: Poly, r: number): MPoly {
  if (r <= 0) return [p];
  if (isConvexPoly(p)) {
    const e = erodeConvex(p[0], r);
    return e.length ? [[e]] : [];
  }
  const s = simplify(p);
  return dropSmall(intersect(difference([s], erodeParts(s, r)), [p]));
}

/**
 * Opening of one piece. The radius is held a few millimetres short of 4 m so a part exactly 8.00 m wide (a
 * 14.00 m plot less two 3 m setbacks) survives the clean-up: the rule forbids parts narrower than 8 m, and
 * setbacks, snapping and the projection each leave sub-millimetre noise on an exact 8 m width.
 */
function openPiece(p: Poly, radius: number): MPoly {
  const r = radius - MODEL.geometryTolerance;
  if (isConvexPoly(p)) return erodeConvex(p[0], r).length ? [p] : [];
  const s = simplify(p);
  const e = dropSmall(pcDifference([s], erodeParts(s, r)));
  if (!e.length) return [];
  const grown = union(e, ...e.map((q) => miterGrowParts(q, r)));
  return dropSmall(pcIntersect(grown, [p]));
}

export function openPlate(m: MPoly, radius: number = MODEL.openingRadius): MPoly {
  return dropSmall(dropSmall(m).flatMap((p) => openPiece(p, radius)));
}

/** The opening radius for a track, told apart by its minimum plate: low-rise parts may be 4 m wide, tower parts 8 m. */
export const openingRadiusFor = (minPlate: number): number => (minPlate === MODEL.minPlateLowrise ? MODEL.openingRadiusLowrise : MODEL.openingRadius);

export function largestPiece(m: MPoly): Poly | null {
  let best: Poly | null = null;
  let bestA = 0;
  for (const p of m) {
    const a = polyArea(p);
    if (a > bestA) {
      bestA = a;
      best = p;
    }
  }
  return best;
}

/** The largest piece of m lying inside parent (pieces of an opened subset lie wholly in one parent piece). */
export function followPiece(m: MPoly, parent: Poly): Poly | null {
  return largestPiece(m.filter((p) => pointInPoly(interiorPoint(p), parent)));
}

// Lit area and the sellable (or lettable) figure (SPEC 15.H as amended for the aim). A floor that holds flats or
// offices sells no more than its lit area: the floor minus the floor shrunk inward by the useful depth (the
// farthest a sellable room may be from an outside wall). Parking sits on the lowest floors and is exempt.
//
// Shrinking distributes over a cut: shrink(plate ∩ {depth <= t}) = shrink(plate) ∩ {depth <= t - d}. So a search
// that cuts a slice from the rear shrinks each distinct slice once and measures every cut with a half-plane area.

import { MODEL } from '../rules';
import type { Env } from './env';
import { areaHalfPlane, mpolyArea, polyArea } from './geom';
import type { MPoly, Poly, Pt } from './geom';
import { erode } from './morph';
import { fmtArea, fmtInt, fmtM1, fmtPct } from './round';
import type { UsableArea } from './types';

const SHRUNK = new WeakMap<Poly, Map<number, MPoly>>();

/** The plate shrunk inward by d (the part more than d from its outline), computed once per plate and depth. */
export function shrunk(p: Poly, d: number): MPoly {
  let byDepth = SHRUNK.get(p);
  if (!byDepth) {
    byDepth = new Map();
    SHRUNK.set(p, byDepth);
  }
  let m = byDepth.get(d);
  if (!m) {
    m = erode(p, d);
    byDepth.set(d, m);
  }
  return m;
}

/** Lit area: the plate's area minus the area of the plate shrunk inward by d, sq m (exact). */
export function litArea(p: Poly, d: number): number {
  return Math.max(0, polyArea(p) - mpolyArea(shrunk(p, d)));
}

/** Area of the shrunk plate on the kept side of a cut { dot(n, q) <= c } (pass c already moved in by d). */
export function shrunkBelow(p: Poly, d: number, n: Pt, c: number): number {
  let s = 0;
  for (const q of shrunk(p, d)) s += areaHalfPlane(q, n, c);
  return s;
}

/** One floor as the sellable figure sees it: shown area (whole sq m) and the share of it within the useful depth. */
export interface FloorLight {
  area: number;
  lit: number;
}

/** Each floor's shown area and lit share, from its plate. */
export function floorLights(floors: Poly[], d: number): FloorLight[] {
  return floors.map((p) => {
    const a = polyArea(p);
    return { area: Math.round(a), lit: a > 0 ? Math.min(1, litArea(p, d) / a) : 1 };
  });
}

/**
 * Parking, units and the sellable (or lettable) area, in this order: net area = floor area minus parking (when
 * parking counts toward floor area), then sellable = net area times the share, less what the lit cap takes. Parking
 * fills the lowest floors first; on each other floor (or the rest of a floor parking shares) the sellable part is at
 * most its lit area. Units fill the sellable area. With no floors (or no floor over the cap) this is the plain share.
 */
export function usableOf(env: Env, gfa: number, floors: FloorLight[]): { spaces: number; area: number; units: number | null; usable: UsableArea } {
  const p = env.type.params;
  const byArea = Math.ceil(gfa / p.parkingAreaPerSpace - 1e-9);
  const per = MODEL.parkingAreaPerSpace;
  const share = env.input.sellableShare;
  const counted = env.input.countParking;
  /** Sellable area lost to the lit cap, and the floor area beyond the useful depth, with this much parking below. */
  const capOf = (parked: number): { cut: number; deep: number } => {
    let left = parked;
    let cut = 0;
    let deep = 0;
    for (const f of floors) {
      const park = Math.min(f.area, left);
      left -= park;
      const net = f.area - park;
      if (net <= 0) continue;
      deep += net * (1 - f.lit);
      if (f.lit < share) cut += net * (share - f.lit);
    }
    return { cut, deep };
  };
  const sellableOf = (spaces: number): number => {
    const parked = counted ? spaces * per : 0;
    return Math.max(0, Math.floor(Math.max(0, gfa - parked) * share - capOf(parked).cut + 1e-9));
  };
  let spaces = byArea;
  let units: number | null = null;
  if (env.type.hasUnits && p.parkingUnitMinSize !== null && p.parkingPerUnit !== null) {
    const u = env.input.avgUnit;
    const perUnit = u >= p.parkingUnitMinSize ? p.parkingPerUnit : 0;
    const need = (k: number): number => Math.max(byArea, Math.ceil(k * perUnit - 1e-9));
    // Parking inside floor area comes off the net area; find the most units that still fit their own parking.
    let k = Math.max(0, Math.floor(sellableOf(byArea) / u + 1e-9));
    while (k > 0 && k * u > sellableOf(need(k)) + 1e-9) k--;
    units = k;
    spaces = need(k);
  }
  const area = spaces * per;
  const parkingArea = counted ? area : 0;
  const netArea = Math.max(0, gfa - parkingArea);
  const sellable = sellableOf(spaces);
  const plain = Math.floor(netArea * share + 1e-9);
  const lost = Math.max(0, plain - sellable);
  const deepArea = lost > 0 ? Math.round(capOf(parkingArea).deep) : 0;
  const word = env.type.saleableWord;
  const pct = fmtPct(share);
  const depth = fmtM1(env.usefulDepth);
  const tail = lost > 0 ? `${pct} of that is ${fmtArea(plain)}, less ${fmtArea(lost)} more than ${depth} from an outside wall: ${fmtArea(sellable)} ${word}.` : `${pct} of that is ${fmtArea(sellable)} ${word}.`;
  const sentence = counted
    ? `${fmtArea(gfa)} of floor area minus ${fmtArea(parkingArea)} of parking (${fmtInt(spaces)} spaces at ${per} sq m) leaves ${fmtArea(netArea)}; ${tail}`
    : `${fmtArea(gfa)} of floor area, with parking in basements outside it; ${tail}`;
  return { spaces, area, units, usable: { parkingArea, netArea, share, sellable, word, sentence, usefulDepth: env.usefulDepth, tooDeep: deepArea, capCut: lost } };
}

/** The note when the lit cap lowers the figure; null when it does not. */
export function litNote(env: Env, u: UsableArea): string | null {
  if (u.capCut <= 0) return null;
  const floors = env.type.hasUnits ? 'flat floors' : 'office floors';
  return `${fmtArea(u.tooDeep)} of the ${floors} is more than ${fmtM1(u.usefulDepth)} from an outside wall, too deep to ${env.type.hasUnits ? 'sell' : 'let'}. Each floor counts no more than its area within ${fmtM1(u.usefulDepth)}, so the ${u.word} area is ${fmtArea(u.capCut)} less than ${fmtPct(u.share)} of the net area.`;
}

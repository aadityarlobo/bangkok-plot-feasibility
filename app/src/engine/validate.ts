// Input checks (SPEC 5, 7, 15.C.4, 16.4). Each failure is a plain sentence; any failure means no numbers.

import { BUILDING_TYPES, MODEL, ZONE_Y10_4 } from '../rules';
import type { EngineInput, EngineSite, ZoneFeature } from '../types';
import { dist, pointInPoly, pointSegDist, ringSignedArea, segmentsIntersect, sub, cross } from './geom';
import type { Poly, Pt } from './geom';
import { makeProjection, plotOrigin } from './project';
import type { Problem } from './types';

const fmt = (x: number): string => x.toLocaleString('en-US', { maximumFractionDigits: 1 });

function inRange(x: number, lo: number, hi: number): boolean {
  return Number.isFinite(x) && x >= lo && x <= hi;
}

function checkScalars(input: EngineInput, out: Problem[]): void {
  const bad = (what: string, lo: number, hi: number, unitText: string): void => {
    out.push({ code: 'input-out-of-range', message: `${what} must be between ${fmt(lo)} and ${fmt(hi)}${unitText}.` });
  };
  if (!inRange(input.floorHeight, MODEL.floorHeightMin, MODEL.floorHeightMax)) bad('Floor-to-floor height', MODEL.floorHeightMin, MODEL.floorHeightMax, ' m');
  if (!inRange(input.roofAllowance, MODEL.roofAllowanceMin, MODEL.roofAllowanceMax)) bad('Roof allowance', MODEL.roofAllowanceMin, MODEL.roofAllowanceMax, ' m');
  if (!inRange(input.sellableShare, MODEL.sellableMin, MODEL.sellableMax)) bad(`The ${BUILDING_TYPES[input.buildingType]?.saleableWord ?? 'sellable'} share`, MODEL.sellableMin, MODEL.sellableMax, '');
  if (BUILDING_TYPES[input.buildingType]?.hasUnits && !inRange(input.avgUnit, MODEL.avgUnitMin, MODEL.avgUnitMax)) bad('Average unit size', MODEL.avgUnitMin, MODEL.avgUnitMax, ' sq m');
  if (input.usefulDepth != null && !inRange(input.usefulDepth, MODEL.usefulDepthMin, MODEL.usefulDepthMax)) bad('Useful floor depth', MODEL.usefulDepthMin, MODEL.usefulDepthMax, ' m');
  if (input.aim !== undefined && input.aim !== 'floorArea' && input.aim !== 'sellable') out.push({ code: 'input-out-of-range', message: 'Pick what the designs aim for.' });
  const ceilingPct = ZONE_Y10_4.bonusCeiling * 100;
  if (!inRange(input.bonusPct, 0, ceilingPct) || input.bonusPct % ZONE_Y10_4.bonusStepPct !== 0) {
    out.push({ code: 'input-out-of-range', message: `The floor area bonus must be 0 to ${fmt(ceilingPct)}% in steps of ${fmt(ZONE_Y10_4.bonusStepPct)}%.` });
  } else if (input.bonusPct > 0 && input.bonusRoute === 'none') {
    out.push({ code: 'bonus-route-missing', message: 'Pick how the floor area bonus is earned: affordable housing, water retention or a green building rating.' });
  }
  if (!BUILDING_TYPES[input.buildingType]) out.push({ code: 'input-out-of-range', message: 'Pick a building type.' });
}

/** Zone code under a point, from the neighbouring zones, or null. */
function zoneAt(p: Pt, zones: ZoneFeature[], toLocal: (q: [number, number]) => Pt): string | null {
  for (const z of zones) {
    for (const poly of z.polygons) {
      const local: Poly = poly.map((r) => r.map(toLocal));
      if (pointInPoly(p, local)) return z.code;
    }
  }
  return null;
}

function checkZone(pts: Pt[], site: EngineSite, toLocal: (q: [number, number]) => Pt, out: Problem[]): void {
  const polys: Poly[] = site.zone.polygons.map((poly) => poly.map((r) => r.map(toLocal)));
  const segs: [Pt, Pt][] = polys.flatMap((poly) => poly.flatMap((r) => r.map((a, i): [Pt, Pt] => [a, r[(i + 1) % r.length]])));
  const tol = MODEL.checkTolerance * 10;
  const inside = (p: Pt): boolean => polys.some((poly) => pointInPoly(p, poly)) || segs.some(([a, b]) => pointSegDist(p, a, b) < tol);
  const name = site.zone.code;
  const firstOut = pts.find((p) => !inside(p));
  if (firstOut) {
    const other = zoneAt(firstOut, site.neighbours, toLocal);
    out.push({
      code: 'outside-zone',
      message: other ? `The plot is not wholly inside ${name}: a corner lies in ${other}.` : `The plot is not wholly inside ${name}.`,
    });
    return;
  }
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (const [c, d] of segs) {
      const d1 = cross(sub(b, a), sub(c, a));
      const d2 = cross(sub(b, a), sub(d, a));
      const d3 = cross(sub(d, c), sub(a, c));
      const d4 = cross(sub(d, c), sub(b, c));
      const eps = tol * (dist(a, b) + dist(c, d));
      if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) {
        out.push({ code: 'outside-zone', message: `The plot crosses the edge of ${name}.`, edgeIndex: i });
        return;
      }
    }
  }
}

function checkZoneData(site: EngineSite, out: Problem[]): void {
  // The baked zone stores OSR in percent (4), the rule table as a share (0.04); either form is accepted.
  const osrOk = Math.abs(site.zone.osr - ZONE_Y10_4.osr) < 1e-9 || Math.abs(site.zone.osr - ZONE_Y10_4.osr * 100) < 1e-9;
  if (site.zone.code !== ZONE_Y10_4.code || site.zone.far !== ZONE_Y10_4.far || !osrOk) {
    out.push({
      code: 'zone-data-mismatch',
      message: `The zone data (${site.zone.code}, FAR ${site.zone.far}, open space ${site.zone.osr}) does not match the rule table (${ZONE_Y10_4.code}, FAR ${ZONE_Y10_4.far}).`,
    });
  }
}

function checkEdges(input: EngineInput, out: Problem[]): void {
  const edges = input.edges;
  if (!edges.some((e) => e.kind === 'road')) {
    out.push({
      code: 'no-road-edge',
      message: 'Pick the edge that faces the road. A plot with no public road edge follows a different rule (Bangkok ordinance clause 52(6)) that this tool does not cover.',
    });
  }
  const widthByRoad = new Map<string, number>();
  edges.forEach((e, i) => {
    if (e.kind === 'road') {
      if (e.width === null) {
        out.push({ code: 'road-width-missing', message: `Enter the legal width of the road on edge ${i + 1}; the city register has none.`, edgeIndex: i });
        return;
      }
      if (!inRange(e.width, MODEL.roadWidthMin, MODEL.roadWidthMax)) {
        out.push({ code: 'road-width-out-of-range', message: `The road width on edge ${i + 1} must be between ${MODEL.roadWidthMin} and ${MODEL.roadWidthMax} m.`, edgeIndex: i });
        return;
      }
      if (e.plannedWidth !== null && !inRange(e.plannedWidth, MODEL.roadWidthMin, MODEL.roadWidthMax)) {
        out.push({ code: 'planned-width-out-of-range', message: `The planned road width on edge ${i + 1} must be between ${MODEL.roadWidthMin} and ${MODEL.roadWidthMax} m.`, edgeIndex: i });
      }
      const key = e.roadKey ?? `edge:${i}`;
      const prev = widthByRoad.get(key);
      if (prev !== undefined && prev !== e.width) {
        out.push({ code: 'road-width-conflict', message: `Edge ${i + 1} is on the same road as another edge but has a different width; one road has one width.`, edgeIndex: i });
      } else widthByRoad.set(key, e.width);
    } else if (e.kind === 'waterway') {
      if (e.width === null) out.push({ code: 'waterway-width-missing', message: `Enter the width of the waterway on edge ${i + 1}.`, edgeIndex: i });
      else if (!(e.width > 0 && e.width <= MODEL.waterWidthMax)) {
        out.push({ code: 'waterway-width-out-of-range', message: `The waterway width on edge ${i + 1} must be more than 0 and at most ${MODEL.waterWidthMax} m.`, edgeIndex: i });
      }
    }
  });
}

/** All problems with the input. An empty list means the engine can run. */
export function validate(input: EngineInput, site: EngineSite): Problem[] {
  const out: Problem[] = [];
  const n = input.plot.length;
  if (n < 3) {
    out.push({ code: 'too-few-corners', message: 'Keep clicking: a plot needs at least 3 corners.' });
    return out;
  }
  if (input.plot.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[1]) > 89)) {
    out.push({ code: 'bad-corner', message: 'A corner has an invalid position.' });
    return out;
  }
  if (input.edges.length !== n) {
    out.push({ code: 'edges-mismatch', message: 'Every edge needs its settings: the edge list does not match the corners.' });
    return out;
  }
  checkScalars(input, out);
  checkEdges(input, out);
  checkZoneData(site, out);

  const proj = makeProjection(plotOrigin(input.plot));
  const pts = input.plot.map((p) => proj.toLocal(p));
  let geometryOk = true;
  for (let i = 0; i < n; i++) {
    if (dist(pts[i], pts[(i + 1) % n]) < MODEL.mergeDistance) {
      out.push({ code: 'corners-too-close', message: `Corners ${i + 1} and ${((i + 1) % n) + 1} are closer than ${MODEL.mergeDistance} m; they will be merged.`, edgeIndex: i });
      geometryOk = false;
    }
  }
  if (geometryOk && selfCrossing(pts)) {
    out.push({ code: 'self-crossing', message: 'The outline crosses itself.' });
    geometryOk = false;
  }
  if (geometryOk) {
    const area = Math.abs(ringSignedArea(pts));
    if (area < MODEL.minPlotArea) out.push({ code: 'plot-too-small', message: `The plot is ${fmt(area)} sq m; the tool needs at least ${fmt(MODEL.minPlotArea)} sq m.` });
    if (area > MODEL.maxPlotArea) out.push({ code: 'plot-too-large', message: `The plot is ${fmt(area)} sq m; the tool handles at most ${fmt(MODEL.maxPlotArea)} sq m.` });
    checkZone(pts, site, proj.toLocal, out);
  }
  return out;
}

/** Any two non-adjacent edges touching, or adjacent edges folding back on each other. */
export function selfCrossing(pts: Pt[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    // Adjacent edges that double back (zero-angle spike).
    const c = pts[(i + 2) % n];
    const ab = sub(b, a);
    const bc = sub(c, b);
    const crs = cross(ab, bc);
    const dt = ab[0] * bc[0] + ab[1] * bc[1];
    if (Math.abs(crs) < 1e-9 * Math.hypot(...ab) * Math.hypot(...bc) && dt < 0) return true;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect(a, b, pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

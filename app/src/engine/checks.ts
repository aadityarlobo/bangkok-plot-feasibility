// A design's numbers and checklist, computed from its floor plates alone. Used for every generated design
// and for pushed designs, so a design is judged by exactly the same rows however it was made.

import { MODEL, RULES } from '../rules';
import type { LngLat } from '../types';
import type { Env } from './env';
import { capForClass } from './env';
import { clipConvex, mpolyArea, pointInPoly, pointSegDist, polyArea, polySegs, ringSignedArea, segSetDist } from './geom';
import type { MPoly, Poly, Ring } from './geom';
import { fbDistance, slopeExcess } from './height';
import type { HeightModel } from './height';
import { classify, facade, laneBand, laneClearance, requiredOpen } from './measure';
import { cornerSplays, lowriseSetbacks, setbackSegments, towerSetbacks } from './setbacks';
import { areaR, areaUp, fmt2, fmtArea, fmtInt, fmtM1, fmtM2, fmtPct, h1, r2 } from './round';
import type { CheckRow, Design, DesignId, LngLatMulti, LngLatPolygon, PushRequest, TrackId } from './types';
import { SLOPE_FACTOR } from './plotctx';

const FRONT = RULES['B-FRONT'].params;
const LANE = RULES['B-FIRE'].params;
const TWO = RULES['B-HEIGHT-2'].params;
const BONUS = RULES['Z-BONUS'].params;

export interface DesignDraft {
  id: DesignId;
  name: string;
  track: TrackId;
  floors: Poly[];
  podiumFloors: number;
  limit: Design['limit'];
  hm: HeightModel;
  reasons: string[];
  notes: string[];
  pushed: PushRequest | null;
}

export function polyToLngLat(env: Env, p: Poly): LngLatPolygon {
  return p.map((r) => r.map((q): LngLat => env.ctx.proj.toLngLat(q)));
}

export const mpolyToLngLat = (env: Env, m: MPoly): LngLatMulti => m.map((p) => polyToLngLat(env, p));

function insidePlot(env: Env, plate: Poly): boolean {
  const ring = env.ctx.ring;
  const tol = MODEL.geometryTolerance;
  return plate.every((r) => r.every((v) => pointInPoly(v, [ring]) || env.ctx.edges.some((e) => pointSegDist(v, e.a, e.b) <= tol)));
}

/** Worst setback shortfall over all plates, in m (0 when every plate keeps every setback). */
function setbackShortfall(env: Env, floors: Poly[], distances: number[]): { short: number; edge: number } {
  const segs = setbackSegments(env.ctx);
  let worst = { short: 0, edge: -1 };
  for (const plate of floors) {
    const ps = polySegs(plate);
    const inside = insidePlot(env, plate);
    segs.forEach((s, i) => {
      const d = inside ? segSetDist(ps, [{ a: s.a, b: s.b }]) : 0;
      const short = distances[i] - d;
      if (short > worst.short) worst = { short, edge: i };
    });
  }
  return worst;
}

function bonusCondition(env: Env, gfaCapNoBonus: number): string {
  const extra = env.plotArea * env.zone.far * (env.input.bonusPct / 100);
  switch (env.input.bonusRoute) {
    case 'affordable':
      return `Provide at least ${fmtArea(areaUp(extra / BONUS.affordableMultiple))} of affordable housing (extra floor area ${fmtArea(areaR(extra))} / ${BONUS.affordableMultiple}).`;
    case 'water': {
      const steps = env.input.bonusPct / env.zone.bonusStepPct;
      const volume = (steps * BONUS.waterVolumePerStep * env.plotArea) / BONUS.waterPlotAreaPerVolume;
      return `Provide at least ${fmtInt(Math.ceil(volume - 1e-9))} cubic metres of water retention (${BONUS.waterVolumePerStep} per ${BONUS.waterPlotAreaPerVolume} sq m of land for each ${env.zone.bonusStepPct}%).`;
    }
    case 'green':
      return `Obtain a green building rating of level ${env.input.bonusPct / BONUS.greenPctPerLevel} or higher.`;
    case 'none':
      return `No bonus: cap ${fmtArea(gfaCapNoBonus)}.`;
  }
}

function parking(env: Env, gfa: number): { spaces: number; area: number; units: number | null; saleable: number } {
  const p = env.type.params;
  const byArea = Math.ceil(gfa / p.parkingAreaPerSpace - 1e-9);
  const per = MODEL.parkingAreaPerSpace;
  const share = env.input.sellableShare * gfa;
  const counted = env.input.countParking;
  if (!env.type.hasUnits || p.parkingUnitMinSize === null || p.parkingPerUnit === null) {
    const area = byArea * per;
    return { spaces: byArea, area, units: null, saleable: Math.max(0, Math.floor(share - (counted ? area : 0))) };
  }
  const u = env.input.avgUnit;
  const perUnit = u >= p.parkingUnitMinSize ? p.parkingPerUnit : 0;
  if (!counted) {
    const units = Math.floor(share / u + 1e-9);
    const spaces = Math.max(byArea, Math.ceil(units * perUnit - 1e-9));
    return { spaces, area: spaces * per, units, saleable: Math.floor(share) };
  }
  // Parking inside floor area comes off the sellable area; find the most units that still fit.
  let units = Math.max(0, Math.floor(share / u));
  while (units > 0 && units * u + Math.max(byArea, Math.ceil(units * perUnit)) * per > share + 1e-9) units--;
  const spaces = Math.max(byArea, Math.ceil(units * perUnit));
  return { spaces, area: spaces * per, units, saleable: Math.max(0, Math.floor(share - spaces * per)) };
}

const row = (ruleId: string, label: string, required: string, provided: string, pass: boolean | null, note = ''): CheckRow => ({ ruleId, label, required, provided, pass, note });

export function finishDesign(env: Env, d: DesignDraft): Design {
  const input = env.input;
  const fh = input.floorHeight;
  const floors = d.floors;
  const m = floors.length;
  const exact = floors.map(polyArea);
  const disp = exact.map(areaR);
  let running = 0;
  const floorRows = floors.map((p, k) => {
    running += disp[k];
    return { level: k + 1, base: h1(k * fh), top: h1((k + 1) * fh), polygons: [polyToLngLat(env, p)], area: disp[k], runningTotal: running };
  });
  const gfaDisp = running;
  const gfaExact = exact.reduce((s, x) => s + x, 0);
  const roofDeck = m * fh;
  const maxDisp = Math.max(0, ...disp);
  const cls = classify(roofDeck, gfaDisp, maxDisp);
  const big = cls.highRise || cls.extraLarge;
  const cap = capForClass(env, big);
  const ground = floors[0] ?? null;
  const groundExact = ground ? polyArea(ground) : 0;
  const coverage = areaR(groundExact);
  const req = requiredOpen(env, Math.max(gfaDisp, gfaExact), Math.max(maxDisp, ...exact, 0), big);
  const reqDisp = areaUp(req.value);
  const openExact = env.plotArea - groundExact;
  const openDisp = areaR(openExact);
  const laneOn = big;
  const lane = ground && laneOn ? laneBand(env, ground) : null;
  // Planted ground (SPEC 15.F.3): plot minus ground plate minus the paved lane, unless the lane counts as planted.
  const plantedExact = lane && !input.fireLanePlanted ? openExact - mpolyArea(lane) : openExact;
  const plantedDisp = areaR(plantedExact);
  const plantedReq = env.zone.plantedShare * req.value;
  const plantedReqDisp = areaUp(plantedReq);
  const pk = parking(env, gfaDisp);

  const checklist: CheckRow[] = [];
  // Use.
  const use = env.officeUse;
  if (use.applies) {
    const over = gfaDisp > use.threshold;
    checklist.push(row(env.type.useRuleId, 'Use: office size', `Above ${fmtArea(use.threshold)}: road ≥ ${RULES['Z-USE-OFFICE'].params.minRoadWidth} m or station ≤ ${RULES['Z-USE-OFFICE'].params.stationRadius} m`, `${fmtArea(gfaDisp)}; ${use.text}`, over ? use.ok : true, use.nearLimit ? 'Station distance is close to the limit: check on site.' : ''));
  } else {
    checklist.push(row(env.type.useRuleId, 'Use: zone ย.10', `${env.type.label} allowed`, 'Allowed at any size', true));
  }
  // Frontage.
  if (big) {
    const needLarge = gfaDisp > FRONT.largeAreaThreshold;
    const f = needLarge ? env.frontage18 : env.frontage10;
    const w = needLarge ? FRONT.largeRoadWidth : FRONT.minRoadWidth;
    checklist.push(row('B-FRONT', 'Frontage', `${fmtM2(FRONT.minFrontage)} on a road ≥ ${fmt2(w)} m`, f ? `${fmtM2(f.chain.length)} on ${f.road.name ?? 'the road'} (${f.road.width} m)` : 'none', f !== null));
    checklist.push(row('B-FRONT', 'Road continues at that width to another public road', 'Continuous', 'Assumed, not verified', null));
  } else {
    checklist.push(row('B-FRONT', 'Frontage', 'Only for high-rise or extra-large buildings', 'Not needed', null));
  }
  // Floor area.
  const farOk = gfaDisp <= cap.disp && gfaExact <= cap.exact + MODEL.checkTolerance;
  checklist.push(row('Z-FAR', 'Floor area', `≤ ${fmtArea(cap.disp)}`, fmtArea(gfaDisp), farOk, cap.reasons.join(' ') || (farOk ? '' : `Over by ${fmtArea(gfaDisp - cap.disp)}.`)));
  if (input.bonusPct > 0) checklist.push(row('Z-BONUS', 'Bonus condition', bonusCondition(env, areaR(env.zone.far * env.plotArea)), 'Not checked: depends on the scheme', null));
  // Height slope.
  let worstSlope = { area: 0, height: 0, level: 0 };
  floors.forEach((p, k) => {
    const x = slopeExcess(p, d.hm, (k + 1) * fh + input.roofAllowance);
    if (x.area > worstSlope.area || x.height > worstSlope.height) worstSlope = { ...x, level: k + 1 };
  });
  // Fails only when a floor is measurably over the slope: more than the tolerance high and over a visible area.
  const slopeOk = worstSlope.height <= MODEL.geometryTolerance || worstSlope.area < MODEL.slopeAreaTolerance;
  const topLimit = ground ? SLOPE_FACTOR * fbDistance(polySegs(floors[m - 1]), d.hm) : 0;
  checklist.push(
    row(
      'B-HEIGHT',
      'Height slope',
      `Each floor under ${SLOPE_FACTOR} × distance to the far side of the road`,
      `Top ${fmtM1(roofDeck + input.roofAllowance)} with roof; limit at the top floor's nearest point ${fmtM1(topLimit)}`,
      slopeOk,
      slopeOk ? '' : `Floor ${worstSlope.level} is ${fmtM1(worstSlope.height)} over the slope (${fmtArea(areaR(worstSlope.area))} above it).`,
    ),
  );
  if (env.ctx.roads.length > 1) {
    if (d.hm.mode === 'wider' && d.hm.corner) {
      const len = ground ? d.hm.corner.length : 0;
      checklist.push(row('B-HEIGHT-2', 'Length along the narrower road (corner)', `≤ ${TWO.maxBuildingLength} m`, fmtM2(len), len <= TWO.maxBuildingLength));
    } else if (d.hm.mode === 'wider' && d.hm.parallel) {
      checklist.push(row('B-HEIGHT-2', 'Width along the wider road (parallel roads)', `≤ ${TWO.maxBuildingLength} m`, fmtM2(d.hm.parallel.length), d.hm.parallel.length <= TWO.maxBuildingLength));
    } else {
      checklist.push(row('B-HEIGHT-2', 'Two roads', 'Wider-road rule', 'Not used: each point follows its nearest road', null));
    }
  }
  // Setbacks.
  const sb = big ? towerSetbacks(env.ctx, input.fireLanePlanted) : lowriseSetbacks(env.ctx, m, roofDeck);
  const short = setbackShortfall(env, floors, sb.map((s) => s.distance));
  const sbOk = short.short <= MODEL.geometryTolerance;
  const sbEdge = short.edge >= 0 ? env.ctx.edges[short.edge].orig + 1 : 0;
  checklist.push(
    row(
      big ? 'B-HR-SB' : 'B-SB-ROAD',
      'Setbacks',
      big ? `${fmtM2(RULES['B-HR-SB'].params.distance)} from every edge (more on planned roads)` : `By edge: ${[...new Set(sb.map((s) => fmtM2(s.distance)))].join(', ')}`,
      sbOk ? 'Kept on every edge' : `Short on edge ${sbEdge}`,
      sbOk,
      sbOk ? '' : `Edge ${sbEdge} is ${fmtM2(short.short)} too close.`,
    ),
  );
  if (!big) {
    const splays = cornerSplays(env.ctx);
    if (splays.length) {
      const over = floors.reduce((s, p) => s + splays.reduce((a, t) => a + p.reduce((b, r) => b + ringSignedArea(clipConvex(r, orient(t))), 0), 0), 0);
      checklist.push(row('B-CORNER', 'Corner splay', `${RULES['B-CORNER'].params.leg} m chamfer clear`, over >= MODEL.slopeAreaTolerance ? `${fmtArea(areaR(over))} inside it` : 'Clear', over < MODEL.slopeAreaTolerance));
    }
  }
  // Fire lane.
  if (big && ground) {
    const need = laneClearance(env);
    const laneShort = setbackShortfall(env, [ground], need);
    const ok = laneShort.short <= MODEL.geometryTolerance;
    checklist.push(row('B-FIRE', 'Fire lane', `${fmtM2(LANE.width)} clear all round, reaching the road`, ok ? 'Fits in the ring around the building' : 'Broken', ok, ok ? '' : `Short by ${fmtM2(laneShort.short)} on edge ${env.ctx.edges[laneShort.edge].orig + 1}.`));
  }
  // Open space and planting.
  const binding = req.parts.reduce((p, q) => (q.value > p.value ? q : p));
  const openOk = openDisp >= reqDisp && openExact >= req.value - 1e-9;
  checklist.push(row(binding.ruleId, 'Open space', `≥ ${fmtArea(reqDisp)}`, fmtArea(openDisp), openOk, `Largest of: ${req.parts.map((q) => `${q.ruleId} ${fmtArea(areaUp(q.value))}`).join(', ')}.`));
  const plantedOk = plantedDisp >= plantedReqDisp && plantedExact >= plantedReq - 1e-9;
  checklist.push(
    row(
      'Z-GREEN',
      'Planted ground',
      `≥ ${fmtArea(plantedReqDisp)} (${fmtPct(env.zone.plantedShare)} of required open space)`,
      fmtArea(plantedDisp),
      plantedOk,
      laneOn && !input.fireLanePlanted ? 'The paved fire lane is not counted as planted.' : '',
    ),
  );
  // Facade.
  if (ground) {
    const f = facade(env, ground);
    checklist.push(
      row(
        'B-FACADE',
        'Road-facing line',
        `> ${fmtM2(f.needed)} (1/${RULES['B-FACADE'].params.perimeterDivisor} of perimeter), ≤ ${RULES['B-FACADE'].params.maxDistance} m from the road`,
        f.length > 0 ? `${fmtM2(f.length)} at up to ${fmtM2(f.distance)}` : `none within ${RULES['B-FACADE'].params.maxDistance} m`,
        f.pass,
      ),
    );
  }
  // Informative rows.
  checklist.push(row(cls.highRise ? 'B-HR' : 'B-XL', 'Class', `High-rise at ${fmt2(RULES['B-HR'].params.heightThreshold)} m; extra-large at ${fmtArea(RULES['B-XL'].params.areaThreshold)}`, classLabel(cls), null));
  checklist.push(
    row(
      'P-PARK',
      'Parking (minimum)',
      env.type.hasUnits ? `Greater of 1 per unit ≥ ${env.type.params.parkingUnitMinSize} sq m and 1 per ${env.type.params.parkingAreaPerSpace} sq m` : `1 per ${env.type.params.parkingAreaPerSpace} sq m`,
      `${fmtInt(pk.spaces)} spaces`,
      null,
      input.countParking ? `Parking counted in floor area (our reading, no ruling found); ${fmtArea(pk.area)} at ${MODEL.parkingAreaPerSpace} sq m a space.` : 'Parking assumed in basements outside floor area.',
    ),
  );
  checklist.push(row('B-HEIGHT-80', 'Wide-road height rule', `Road ≥ ${RULES['B-HEIGHT-80'].params.wideRoadWidth} m within ${RULES['B-HEIGHT-80'].params.reach} m`, 'Not checked', null));
  checklist.push(row('N-AREA-HEIGHT', 'Area-specific height limit', 'None found for this zone', 'Searched: plan text, BMA map server layers, airport layer', null));
  checklist.push(row('N-RETAIL-2005', '2005 retail ordinance', 'Covers this zone', 'Not modelled', null));
  checklist.push(row('N-NOT-MODELLED', 'Hotels and retail', 'Own conditions in this zone', 'Not modelled', null));

  const valid = checklist.every((c) => c.pass !== false);
  return {
    id: d.id,
    name: d.name,
    track: d.track,
    available: m > 0,
    valid: m > 0 && valid,
    reasons: d.reasons,
    pushed: d.pushed,
    floors: floorRows,
    floorsCount: m,
    floorArea: gfaDisp,
    far: r2(gfaDisp / env.plotArea),
    height: { roofDeck: h1(roofDeck), withRoof: h1(roofDeck + input.roofAllowance) },
    highRise: cls.highRise,
    extraLarge: cls.extraLarge,
    classLabel: classLabel(cls),
    groundCoverage: coverage,
    openRequired: reqDisp,
    openProvided: openDisp,
    plantedRequired: plantedReqDisp,
    plantedProvided: plantedDisp,
    fireLane: lane ? mpolyToLngLat(env, lane) : null,
    units: pk.units,
    parkingSpaces: pk.spaces,
    parkingArea: pk.area,
    saleableArea: pk.saleable,
    saleableWord: env.type.saleableWord,
    podiumFloors: d.podiumFloors,
    limit: d.limit,
    checklist,
    notes: d.notes,
  };
}

function orient(t: Ring): Ring {
  return ringSignedArea(t) >= 0 ? t : t.slice().reverse();
}

function classLabel(c: { highRise: boolean; extraLarge: boolean }): string {
  if (c.highRise && c.extraLarge) return 'High-rise, extra-large';
  if (c.highRise) return 'High-rise';
  if (c.extraLarge) return 'Extra-large';
  return 'Not high-rise, not extra-large';
}

/** An empty design with its reasons, for a design that cannot be built. */
export function unavailable(env: Env, id: DesignId, name: string, track: TrackId, reasons: string[], hm: HeightModel): Design {
  const d = finishDesign(env, { id, name, track, floors: [], podiumFloors: 0, limit: null, hm, reasons, notes: [], pushed: null });
  return { ...d, available: false, valid: false, checklist: [] };
}

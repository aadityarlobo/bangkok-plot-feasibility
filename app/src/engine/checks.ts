// A design's numbers and checklist, computed from its floor plates alone. Used for every generated design
// and for pushed designs, so a design is judged by exactly the same rows however it was made.

import { MODEL, RULES } from '../rules';
import type { LngLat } from '../types';
import { difference } from './clipper';
import type { Stop } from './design';
import type { Cap, Env } from './env';
import { capForClass } from './env';
import { clipConvex, mpolyArea, pointInPoly, pointSegDist, polyArea, polySegs, ringSignedArea, segSetDist } from './geom';
import type { MPoly, Poly, Ring } from './geom';
import { governingDistance, slopeExcess } from './height';
import type { HeightModel } from './height';
import { classify, facade, laneBand, laneClearance, openBasis, requiredOpen } from './measure';
import { cornerSplays, lowriseSetbacks, setbackSegments, towerSetbacks } from './setbacks';
import { areaR, areaUp, fmt1, fmt2, fmtArea, fmtInt, fmtM1, fmtM2, fmtPct, h1, ratioShown } from './round';
import type { CheckRow, Design, DesignId, Limit, LngLatMulti, LngLatPolygon, OpenSpaceFacts, PushRequest, TrackId } from './types';
import { SLOPE_FACTOR } from './plotctx';
import { floorLights, litNote, usableOf } from './sellable';

const FRONT = RULES['B-FRONT'].params;
const LANE = RULES['B-FIRE'].params;
const TWO = RULES['B-HEIGHT-2'].params;
const BONUS = RULES['Z-BONUS'].params;
const HR = RULES['B-HR'].params;
const FACADE = RULES['B-FACADE'].params;
const OFFICE = RULES['Z-USE-OFFICE'].params;
/** Area comparisons on finished plates allow this much for the round trip through longitude and latitude and the 1 mm grid, sq m. */
const AREA_TOL = 0.01;
/** The slope row's area-measured limit is searched upward by doubling steps, at most this many. */
const AREA_LIMIT_DOUBLINGS = 16;

export interface DesignDraft {
  id: DesignId;
  name: string;
  track: TrackId;
  floors: Poly[];
  podiumFloors: number;
  /** What stopped the design as built; null for pushed and unavailable designs. */
  stop: Stop | null;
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
  // A plate repeated on several floors is measured once (a repeat cannot beat the worst so far).
  const seen = new Set<Poly>();
  for (const plate of floors) {
    if (seen.has(plate)) continue;
    seen.add(plate);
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

export function bonusCondition(env: Env, gfaCapNoBonus: number): string {
  const extra = env.plotArea * env.zone.far * (env.input.bonusPct / 100);
  switch (env.input.bonusRoute) {
    case 'affordable':
      // The plan (clause 52) counts floor area given over to homes for low-income households; an office earns it
      // only by holding such homes in the building, so the words say so (DECISIONS 65).
      return env.input.buildingType === 'office'
        ? `Set aside at least ${fmtArea(areaUp(extra / BONUS.affordableMultiple))} of this office building as homes for low-income households (extra floor area ${fmtArea(areaR(extra))} / ${BONUS.affordableMultiple}).`
        : `Provide at least ${fmtArea(areaUp(extra / BONUS.affordableMultiple))} of affordable housing (extra floor area ${fmtArea(areaR(extra))} / ${BONUS.affordableMultiple}).`;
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

/** Plain words for the height a stack ending names. */
function endWords(end: NonNullable<Stop['end']>, floors: number): string {
  const n = `${floors} floor${floors === 1 ? '' : 's'}`;
  // B keeps one plate on every floor: a taller tower needs a plate cut back further by the slope, so it holds less.
  if (end.end === 'slope' && end.constantPlate) return `the height slope stops the building at ${n}: a taller straight tower would need a smaller plate on every floor and hold less`;
  if (end.end === 'slope') return `the height slope stops the building at ${n}`;
  if (end.end === 'lowriseCeiling') return `the low-rise limit of ${HR.heightThreshold} m stops the building at ${n}`;
  return `a taller low-rise building would need wider setbacks and hold less, so it stops at ${n}`;
}

/** The same ending in a few words, for a card. */
function endShort(end: NonNullable<Stop['end']>, floors: number): string {
  const n = `${floors} floor${floors === 1 ? '' : 's'}`;
  if (end.end === 'slope' && end.constantPlate) return `Height slope sets plate and height`;
  if (end.end === 'slope') return `Height slope stops it at ${n}`;
  if (end.end === 'lowriseCeiling') return `Stops below the ${HR.heightThreshold} m low-rise height`;
  return `Wider setbacks would hold less`;
}

/** The cap a design reaches, in a few words, naming the limit that sets it. */
function capShort(cap: Cap): string {
  const a = fmtArea(cap.disp);
  if (cap.kind === 'area30k') return `Reaches the ${a} road-frontage limit`;
  if (cap.kind === 'officeUse') return `Reaches the ${a} office limit`;
  if (cap.kind === 'lowriseCeiling') return `Reaches the ${a} low-rise limit`;
  return `Reaches the ${a} floor area cap`;
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The shown limit of a design built by the engine: what stopped it, in a finished sentence with the numbers. */
function limitOf(env: Env, s: Stop, cap: Cap, gfa: number, floors: number, ground: number, open: OpenSpaceFacts, plantedReq: number): Limit {
  const unusedArea = Math.max(0, cap.disp - gfa);
  const lost = `${fmtArea(unusedArea)} of the allowed ${fmtArea(cap.disp)} cannot be used`;
  const n = `${floors} floor${floors === 1 ? '' : 's'}`;
  if (s.choice) {
    const head = `This design keeps ${fmtArea(open.provided)} open by choice, more than the ${fmtArea(open.required)} required`;
    return {
      kind: 'openSpace',
      ruleId: open.ruleId,
      sentence: unusedArea > 0 ? `${head}; ${fmtArea(unusedArea)} of the allowed ${fmtArea(cap.disp)} is left unbuilt.` : `${head}, and still ${capShort(cap).toLowerCase()} in ${n}.`,
      short: 'Keeps extra open space by choice',
      unusedArea,
    };
  }
  if (s.capped && s.spread) {
    // The limit is reached on the most floors that reach it, each on the smallest plate (C, SPEC 15.G).
    const rounded = gfa < cap.disp ? ` Each floor is shown to the nearest sq m, so the floors add up to ${fmtArea(gfa)}.` : '';
    return { kind: cap.kind, ruleId: cap.ruleId, sentence: `${capShort(cap)} in ${n}, leaving ${fmtArea(open.provided)} of open ground. Fewer floors would need larger plates and cover more ground.${rounded}`, short: capShort(cap), unusedArea };
  }
  if (s.smallBase && !s.capped) {
    // B on a small base: the tower is unchanged; the base gives up floor area to leave the ground open.
    return {
      kind: 'facade',
      ruleId: 'B-FACADE',
      sentence: `The small base under the tower gives up ${fmtArea(s.smallBase)} of floor area to leave ${fmtArea(open.provided)} of open ground; a base as wide as the tower would reach the cap. ${lost}.`,
      short: 'Small base leaves more ground open',
      unusedArea,
    };
  }
  if (s.capped) {
    if (s.shortOfCap > 0) return { kind: 'minPlate', ruleId: cap.ruleId, sentence: `The floor area cap is reached; the last ${fmtArea(s.shortOfCap)} is too small for another floor.`, short: capShort(cap), unusedArea };
    const sentence =
      cap.kind === 'area30k'
        ? `The ${fmtArea(cap.disp)} limit is reached: above it the plot needs ${fmt2(FRONT.minFrontage)} m of frontage on a road at least ${fmt2(FRONT.largeRoadWidth)} m wide.`
        : cap.kind === 'officeUse'
          ? `The ${fmtArea(cap.disp)} office limit is reached: above it an office needs a road at least ${OFFICE.minRoadWidth} m wide or a station within ${OFFICE.stationRadius} m.`
          : cap.kind === 'lowriseCeiling'
            ? `The low-rise limit of ${fmtArea(cap.disp)} is reached: from ${fmtArea(cap.disp + 1)} the building is extra-large and follows the tower rules.`
            : `The floor area cap of ${fmtArea(cap.disp)} is reached at ${floors} floor${floors === 1 ? '' : 's'}.`;
    // The cap is met on exact areas; each floor is then shown to the nearest sq m, so the shown floors can add up
    // to a few sq m less than the cap. Say so, rather than show a total that looks short of the cap it claims.
    const rounded = gfa < cap.disp ? ` Each floor is shown to the nearest sq m, so the floors add up to ${fmtArea(gfa)}.` : '';
    return { kind: cap.kind, ruleId: cap.ruleId, sentence: sentence + rounded, short: capShort(cap), unusedArea };
  }
  if (s.trim) {
    const what =
      s.trim === 'openSpace'
        ? `Open space (${open.basisLabel}, ${fmtArea(open.required)})`
        : s.trim === 'planted'
          ? `Planted ground (${fmtPct(env.zone.plantedShare)} of the required open space, ${fmtArea(plantedReq)})`
          : `The road-facing line rule (longer than 1/${FACADE.perimeterDivisor} of the plate's perimeter, within ${FACADE.maxDistance} m of the road)`;
    const short = s.trim === 'openSpace' ? 'Open space trims the ground plate' : s.trim === 'planted' ? 'Planted ground trims the ground plate' : 'Road-facing line trims the ground plate';
    const ruleId = s.trim === 'openSpace' ? open.ruleId : s.trim === 'planted' ? 'Z-GREEN' : 'B-FACADE';
    const tail = s.end ? ` and ${endWords(s.end, floors)}` : '';
    return { kind: s.trim, ruleId, sentence: `${what} trims the ground plate to ${fmtArea(ground)}${tail}; ${lost}.`, short, unusedArea };
  }
  if (s.end) return { kind: s.end.end, ruleId: s.end.rule, sentence: `${capitalise(endWords(s.end, floors))}; ${lost}.`, short: endShort(s.end, floors), unusedArea };
  return { kind: 'slope', ruleId: 'B-HEIGHT', sentence: `The height slope stops the building at ${floors} floors; ${lost}.`, short: endShort({ end: 'slope', rule: 'B-HEIGHT' }, floors), unusedArea };
}
/**
 * The height at which a plate would first have a measurable area above the slope (the check's own measure), to
 * 0.05 m, searched upward from a height it passes at. Used only when the nearest-point measure reads lower.
 */
function areaLimit(plate: Poly, hm: HeightModel, passes: number, measured: number): number {
  const over = (h: number): boolean => slopeExcess(plate, hm, h).area >= MODEL.slopeAreaTolerance;
  let lo = passes;
  let step = Math.max(1, passes - measured);
  let hi = lo + step;
  for (let i = 0; i < AREA_LIMIT_DOUBLINGS && !over(hi); i++) {
    lo = hi;
    step *= 2;
    hi = lo + step;
  }
  if (!over(hi)) return hi;
  while (hi - lo > 0.05) {
    const mid = (lo + hi) / 2;
    if (over(mid)) hi = mid;
    else lo = mid;
  }
  // Shown to 0.1 m: rounded down, but never below the top the floor passes at.
  return Math.max(passes, Math.floor(lo * 10) / 10);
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
  const pk = usableOf(env, gfaDisp, floorLights(floors, env.usefulDepth));
  const largest = req.parts.reduce((p, q) => (q.value > p.value ? q : p));
  const basis = openBasis(env, largest.ruleId);
  const openSpace: OpenSpaceFacts = { required: reqDisp, provided: openDisp, basis: basis.basis, basisLabel: basis.label, ruleId: largest.ruleId };

  const checklist: CheckRow[] = [];
  // Use.
  const use = env.officeUse;
  if (use.applies) {
    const over = gfaDisp > use.threshold;
    checklist.push(row(env.type.useRuleId, 'Use: office size', `Above ${fmtArea(use.threshold)}: road ≥ ${OFFICE.minRoadWidth} m or station ≤ ${OFFICE.stationRadius} m`, `${fmtArea(gfaDisp)}; ${use.text}`, over ? use.ok : true, use.nearLimit ? 'Station distance is close to the limit: check on site.' : ''));
    // Plan clause 36(2): the road route also needs the road to continue at width to another road, within reach of it.
    if (over && use.roadOk && !use.stationOk) {
      checklist.push(
        row(
          env.type.useRuleId,
          `Road stays ${OFFICE.joinRoadWidth} m wide to another public road`,
          `Joins a road at least ${OFFICE.joinRoadWidth} m wide on one side and ${OFFICE.joinRoadOtherSide} m on the other, within ${OFFICE.joinReach} m of the plot`,
          'Assumed, not verified',
          null,
        ),
      );
    }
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
  // Floor area. A building that is neither high-rise nor extra-large has two limits: the zone cap and the
  // low-rise limit (from 10,000 sq m it is extra-large). The row names both and which one applies.
  const capUsed = big ? cap : env.lowCap;
  // The low-rise limit is a class threshold on the shown total; the exact total is held to the zone cap.
  const farOk = gfaDisp <= capUsed.disp && gfaExact <= cap.exact + MODEL.checkTolerance;
  const lowLimit = RULES['B-XL'].params.areaThreshold - 1;
  const capText = big
    ? `≤ ${fmtArea(cap.disp)}`
    : capUsed.kind === 'lowriseCeiling'
      ? `≤ ${fmtArea(capUsed.disp)}, the low-rise limit (${cap.kind === 'officeUse' ? 'office limit' : 'zone cap'} ${fmtArea(cap.disp)})`
      : `≤ ${fmtArea(capUsed.disp)}, the ${cap.kind === 'officeUse' ? 'office limit' : 'zone cap'} (low-rise limit ${fmtArea(lowLimit)})`;
  const farNote = [...cap.reasons, ...(farOk ? [] : [`Over by ${fmtArea(gfaDisp - capUsed.disp)}.`])].join(' ');
  checklist.push(row('Z-FAR', 'Floor area', capText, fmtArea(gfaDisp), farOk, farNote));
  if (input.bonusPct > 0) checklist.push(row('Z-BONUS', 'Bonus condition', bonusCondition(env, areaR(env.zone.far * env.plotArea)), 'Not checked: depends on the scheme', null));
  // Height slope.
  let worstSlope = { area: 0, height: 0, level: 0 };
  floors.forEach((p, k) => {
    const x = slopeExcess(p, d.hm, (k + 1) * fh + input.roofAllowance);
    if (x.area > worstSlope.area || x.height > worstSlope.height) worstSlope = { ...x, level: k + 1 };
  });
  // Fails only when a floor is measurably over the slope: more than the tolerance high and over a visible area.
  const slopeOk = worstSlope.height <= MODEL.geometryTolerance || worstSlope.area < MODEL.slopeAreaTolerance;
  const measured = ground ? SLOPE_FACTOR * governingDistance(floors[m - 1], d.hm) : 0;
  // The nearest-point measure can read lower than the check: where a floor edge runs along the line between two
  // roads' regions, a point on that line belongs to both and the more generous road governs it, and a corner over
  // the slope by less than the area tolerance is not a failure. A passing row then shows the limit measured the way
  // the check measures it: the height at which the top floor would first have a measurable area above the slope.
  const topWithRoof = roofDeck + input.roofAllowance;
  const topLimit = slopeOk && ground && measured < topWithRoof ? areaLimit(floors[m - 1], d.hm, topWithRoof, measured) : measured;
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
  // Open space and planting. A shortfall within the shown precision would read "480 of 480, Fail", so a
  // failing figure that rounds up to the requirement is shown to 0.1 sq m, rounded down.
  const shown = (exact: number, disp: number, ok: boolean, need: number): string => (!ok && disp >= need ? `${fmt1(Math.floor(exact * 10) / 10)} sq m` : fmtArea(disp));
  const openOk = openDisp >= reqDisp && openExact >= req.value - AREA_TOL;
  checklist.push(
    row(
      largest.ruleId,
      'Open space',
      `≥ ${fmtArea(reqDisp)} (${basis.label})`,
      shown(openExact, openDisp, openOk, reqDisp),
      openOk,
      // Two rules can ask for the same share of the plot (Bangkok and high-rise): name it once.
      `Largest of: ${[...new Set(req.parts.map((q) => `${openBasis(env, q.ruleId).label} ${fmtArea(areaUp(q.value))}`))].join('; ')}.`,
    ),
  );
  const plantedOk = plantedDisp >= plantedReqDisp && plantedExact >= plantedReq - AREA_TOL;
  checklist.push(
    row(
      'Z-GREEN',
      'Planted ground',
      `≥ ${fmtArea(plantedReqDisp)} (${fmtPct(env.zone.plantedShare)} of required open space)`,
      shown(plantedExact, plantedDisp, plantedOk, plantedReqDisp),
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
  const trackCap = d.track === 'tower' ? env.towerCap : env.lowCap;
  const limit = d.stop && m > 0 ? limitOf(env, d.stop, trackCap, gfaDisp, m, coverage, openSpace, plantedReqDisp) : null;
  // Drawn ground: only for a design that will be shown (a failed build attempt is discarded unseen).
  const drawn = ground !== null && (valid || d.pushed !== null);
  const open: MPoly = drawn ? difference([[env.ctx.ring]], [ground]) : [];
  const planted = drawn && lane && !input.fireLanePlanted ? difference(open, lane) : open;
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
    far: ratioShown(gfaDisp, env.plotAreaDisp),
    height: { roofDeck: h1(roofDeck), withRoof: h1(roofDeck + input.roofAllowance) },
    heights: {
      roofDeck: { value: h1(roofDeck), label: 'Height to the roof deck' },
      withRoof: { value: h1(roofDeck + input.roofAllowance), label: 'Height with the roof allowance' },
    },
    highRise: cls.highRise,
    extraLarge: cls.extraLarge,
    classLabel: classLabel(cls),
    groundCoverage: coverage,
    openRequired: reqDisp,
    openProvided: openDisp,
    openSpace,
    plantedRequired: plantedReqDisp,
    plantedProvided: plantedDisp,
    fireLane: lane ? mpolyToLngLat(env, lane) : null,
    plantedPolygons: mpolyToLngLat(env, planted),
    openPolygons: mpolyToLngLat(env, open),
    fireLanePolygons: lane ? mpolyToLngLat(env, lane) : [],
    units: pk.units,
    parkingSpaces: pk.spaces,
    parkingArea: pk.area,
    saleableArea: pk.usable.sellable,
    saleableWord: env.type.saleableWord,
    usable: pk.usable,
    podiumFloors: d.podiumFloors,
    limit,
    limitKind: d.stop && !d.stop.choice && m > 0 ? (d.stop.capped ? 'cap' : 'height') : null,
    checklist,
    notes: withLitNote(d.notes, litNote(env, pk.usable)),
  };
}

const withLitNote = (notes: string[], note: string | null): string[] => (note ? [...notes, note] : notes);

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
  const d = finishDesign(env, { id, name, track, floors: [], podiumFloors: 0, stop: null, hm, reasons, notes: [], pushed: null });
  return { ...d, available: false, valid: false, checklist: [] };
}

/**
 * The limit of a design chosen under "Most sellable area" over the design with the most floor area: what it sells
 * against that design, and why more floor area would not sell more.
 */
export function aimLimit(env: Env, d: Design, most: Design, cap: Cap): Limit {
  const word = d.saleableWord;
  const floors = (k: number): string => `${k} floor${k === 1 ? '' : 's'}`;
  const unusedArea = Math.max(0, cap.disp - d.floorArea);
  const why =
    d.usable.capCut < most.usable.capCut
      ? ` More of each floor lies within ${fmtM1(env.usefulDepth)} of an outside wall.`
      : d.usable.parkingArea < most.usable.parkingArea
        ? ' Less of its floor area goes to parking.'
        : '';
  const head =
    d.saleableArea > most.saleableArea
      ? `Chosen for the most ${word} area: ${fmtArea(d.saleableArea)} on ${floors(d.floorsCount)}, against ${fmtArea(most.saleableArea)} for the design with the most floor area (${fmtArea(most.floorArea)} on ${floors(most.floorsCount)}).${why}`
      : `Chosen for the most ${word} area: the same ${fmtArea(d.saleableArea)} as the design with the most floor area, on ${floors(d.floorsCount)} instead of ${most.floorsCount}.`;
  const tail = unusedArea > 0 ? ` ${fmtArea(unusedArea)} of the allowed ${fmtArea(cap.disp)} is left unbuilt.` : ` It reaches the ${fmtArea(cap.disp)} limit.`;
  return { kind: 'aim', ruleId: '', sentence: head + tail, short: `Most ${word} area`, unusedArea };
}

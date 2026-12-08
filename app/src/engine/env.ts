// Everything an evaluation needs besides geometry: the plot, the type's numbers, the floor area caps
// and the use conditions (SPEC 4, 15.C.2, 16.1).

import { BUILDING_TYPES, MODEL, RULES, ZONE_Y10_4 } from '../rules';
import type { BuildingTypeEntry, ZoneParams } from '../rules';
import type { Aim, EngineInput, EngineSite } from '../types';
import { pointInPoly, pointSegDist } from './geom';
import type { Pt } from './geom';
import { bestChain, buildPlotCtx, primaryRoad } from './plotctx';
import type { Chain, PlotCtx, Road } from './plotctx';
import { areaDown, fmtArea, fmtInt, fmtM2, plotAreaShown, r2 } from './round';

const FRONT = RULES['B-FRONT'].params;
const FAR10 = RULES['B-FAR10'].params;
const XL = RULES['B-XL'].params;

export interface Cap {
  exact: number;
  disp: number;
  reasons: string[];
  /** What sets this cap: the floor area ratio, or a lower limit that replaces it. */
  kind: 'cap' | 'area30k' | 'officeUse' | 'lowriseCeiling';
  ruleId: string;
}

export interface OfficeUse {
  /** Whether the type has a size condition at all. */
  applies: boolean;
  threshold: number;
  roadOk: boolean;
  road: { chain: Chain; road: Road } | null;
  stationDistance: number | null;
  stationName: string | null;
  stationOk: boolean;
  nearLimit: boolean;
  ok: boolean;
  text: string;
}

export interface Env {
  ctx: PlotCtx;
  input: EngineInput;
  type: BuildingTypeEntry;
  zone: ZoneParams;
  /**
   * THE plot area: the outline's area rounded once to 0.1 sq m, as shown. Every legal figure (floor area caps,
   * open-space shares, the bonus, the ratio shown) is computed from this one number, so the shown figures multiply out.
   */
  plotArea: number;
  /** Same as plotArea (kept for readers that name the shown figure). */
  plotAreaDisp: number;
  farRatio: number;
  /** Cap for a high-rise or extra-large building. */
  towerCap: Cap;
  /** Cap for a building that is neither high-rise nor extra-large. */
  plainCap: Cap;
  /** Cap for the low-rise track: plainCap, and under the extra-large threshold. */
  lowCap: Cap;
  frontage10: { chain: Chain; road: Road } | null;
  frontage18: { chain: Chain; road: Road } | null;
  officeUse: OfficeUse;
  primary: Road;
  /** What each design aims for. */
  aim: Aim;
  /** Farthest a sellable room may be from an outside wall, m (the input, or the type's default). */
  usefulDepth: number;
  /** Trim frame: depth(p) = dot(p - origin, inward) grows away from the primary road. */
  origin: Pt;
  inward: Pt;
}

/** A frontage chain qualifies when its displayed length reaches the threshold. */
function qualifying(ctx: PlotCtx, minWidth: number, minLength: number): { chain: Chain; road: Road } | null {
  const best = bestChain(ctx, minWidth);
  return best && r2(best.chain.length) >= minLength ? best : null;
}

function officeUse(ctx: PlotCtx, type: BuildingTypeEntry, site: EngineSite): OfficeUse {
  const cond = type.sizeCondition;
  if (!cond) {
    return { applies: false, threshold: 0, roadOk: true, road: null, stationDistance: null, stationName: null, stationOk: true, nearLimit: false, ok: true, text: '' };
  }
  const road = qualifying(ctx, cond.minRoadWidth, cond.minFrontage);
  let best: { d: number; name: string } | null = null;
  for (const s of site.stations) {
    const p = ctx.proj.toLocal(s.at);
    const d = pointInPoly(p, [ctx.ring]) ? 0 : Math.min(...ctx.edges.map((e) => pointSegDist(p, e.a, e.b)));
    if (!best || d < best.d) best = { d, name: s.name };
  }
  const stationOk = best !== null && best.d <= cond.stationRadius;
  const nearLimit = best !== null && Math.abs(best.d - cond.stationRadius) <= MODEL.stationNearBand;
  const roadText = road
    ? `frontage ${fmtM2(road.chain.length)} on a ${road.road.width} m road`
    : `no frontage of ${cond.minFrontage} m on a road at least ${cond.minRoadWidth} m wide`;
  const stationText = best
    ? `nearest station ${best.name} at ${fmtInt(best.d)} m, measured to the station point${nearLimit ? ' (close to the limit, check on site)' : ''}`
    : 'no station data';
  return {
    applies: true,
    threshold: cond.areaThreshold,
    roadOk: road !== null,
    road,
    stationDistance: best ? Math.round(best.d) : null,
    stationName: best?.name ?? null,
    stationOk,
    nearLimit,
    ok: road !== null || stationOk,
    text: `${roadText}; ${stationText}`,
  };
}

export function buildEnv(input: EngineInput, site: EngineSite): Env {
  const ctx = buildPlotCtx(input);
  const type = BUILDING_TYPES[input.buildingType];
  const zone = ZONE_Y10_4;
  const farRatio = zone.far * (1 + input.bonusPct / 100);
  const plotArea = plotAreaShown(ctx.area);
  const frontage10 = qualifying(ctx, FRONT.minRoadWidth, FRONT.minFrontage);
  const frontage18 = qualifying(ctx, FRONT.largeRoadWidth, FRONT.minFrontage);
  const use = officeUse(ctx, type, site);

  const plainExact = farRatio * plotArea;
  const plainReasons: string[] = [];
  let plain = plainExact;
  let plainKind: Cap['kind'] = 'cap';
  if (use.applies && !use.ok && plain > use.threshold) {
    plain = use.threshold;
    plainKind = 'officeUse';
    plainReasons.push(`Capped at ${fmtArea(use.threshold)}: an office above that needs a ${RULES['Z-USE-OFFICE'].params.minRoadWidth} m road or a station within ${RULES['Z-USE-OFFICE'].params.stationRadius} m (${use.text}).`);
  }
  let tower = Math.min(farRatio, FAR10.maxFar) * plotArea;
  const towerReasons: string[] = [];
  let towerKind: Cap['kind'] = 'cap';
  if (tower > FRONT.largeAreaThreshold && !frontage18) {
    tower = FRONT.largeAreaThreshold;
    towerKind = 'area30k';
    towerReasons.push(`Capped at ${fmtArea(FRONT.largeAreaThreshold)}: above that the plot needs ${FRONT.minFrontage} m of frontage on a road at least ${FRONT.largeRoadWidth} m wide.`);
  }
  if (use.applies && !use.ok && tower > use.threshold) {
    tower = use.threshold;
    towerKind = 'officeUse';
    towerReasons.push(...plainReasons);
  }
  const lowLimit = XL.areaThreshold - 1;
  const lowDisp = Math.min(areaDown(plain), lowLimit);
  const primary = primaryRoad(ctx);
  const ruleOf = (k: Cap['kind']): string => (k === 'area30k' ? 'B-FRONT' : k === 'officeUse' ? 'Z-USE-OFFICE' : k === 'lowriseCeiling' ? 'B-XL' : 'Z-FAR');
  const lowKind: Cap['kind'] = lowDisp < areaDown(plain) ? 'lowriseCeiling' : plainKind;
  return {
    ctx,
    input,
    type,
    zone,
    plotArea,
    plotAreaDisp: plotArea,
    farRatio,
    towerCap: { exact: tower, disp: areaDown(tower), reasons: towerReasons, kind: towerKind, ruleId: ruleOf(towerKind) },
    plainCap: { exact: plain, disp: areaDown(plain), reasons: plainReasons, kind: plainKind, ruleId: ruleOf(plainKind) },
    lowCap: { exact: Math.min(plain, lowDisp), disp: lowDisp, reasons: plainReasons, kind: lowKind, ruleId: ruleOf(lowKind) },
    frontage10,
    frontage18,
    officeUse: use,
    primary,
    aim: input.aim ?? 'floorArea',
    usefulDepth: input.usefulDepth ?? MODEL.usefulDepth[input.buildingType],
    origin: primary.anchor,
    inward: primary.inward,
  };
}

export const capForClass = (env: Env, highRiseOrXl: boolean): Cap => (highRiseOrXl ? env.towerCap : env.plainCap);

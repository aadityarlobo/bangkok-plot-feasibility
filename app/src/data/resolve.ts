// Turns what the user set (CaseInputs) into plain resolved data (EngineInput): auto-detection for
// edges the user has not touched, the road register width, and user widths per road (SPEC 15.A).

import type { CaseInputs, EdgeInput, EngineInput, ResolvedEdge, RoadFeature, SiteData } from '../types';
import { bboxCentre, distance, makeProjection } from './geo';
import { shownRoadName } from './placeNames';
import { plannedRoadFor } from './plannedRoads';
import { autoMatch, nearestRoad, prepareRoads, type RoadIndex } from './roadMatch';

export interface EdgeDetail extends ResolvedEdge {
  /** Id of the corner the edge starts at; the key of its settings. */
  cornerId: string;
  /** Length in metres. */
  length: number;
  /** True when the kind came from auto-detection. */
  auto: boolean;
  /** The road the edge faces, when it was found in the data. */
  road: RoadFeature | null;
  /** Legal width from the road register, when the matched road has one. */
  registerWidth: number | null;
  /** Number of plot edges facing the same road (1 when only this one). */
  edgesOnRoad: number;
  /** Planned width from the plan's road projects (plannedRoads.ts), before any user value. */
  planWidth: number | null;
  /** Plan project code of the widening, e.g. ข๓๘. */
  planCode: string | null;
  plannedSource: 'plan' | 'user' | null;
}

interface SiteIndex {
  roads: RoadIndex;
  byId: Map<string, RoadFeature>;
}

const indexCache = new WeakMap<SiteData, SiteIndex>();

/** The prepared road index for a site, built once per site object. */
export function siteIndex(site: SiteData): SiteIndex {
  let idx = indexCache.get(site);
  if (!idx) {
    idx = { roads: prepareRoads(site.roads), byId: new Map(site.roads.map((r) => [r.id, r])) };
    indexCache.set(site, idx);
  }
  return idx;
}

export const UNTOUCHED: EdgeInput = { kind: 'auto', touched: false };

/** Road key for an edge the user called a road but that faces no road in the data. */
export function userRoadKey(cornerId: string): string {
  return `user:${cornerId}`;
}

export function resolveEdges(inputs: CaseInputs, site: SiteData): EdgeDetail[] {
  const { plot } = inputs;
  if (plot.length < 3) return [];
  const idx = siteIndex(site);
  const proj = makeProjection(bboxCentre(plot.map((c) => c.at)));
  const details = plot.map((corner, i): EdgeDetail => {
    const next = plot[(i + 1) % plot.length];
    const a = corner.at;
    const b = next.at;
    const length = distance(proj.toXY(a), proj.toXY(b));
    const input = inputs.edges[corner.id] ?? UNTOUCHED;
    const base = { cornerId: corner.id, length, road: null, registerWidth: null, edgesOnRoad: 0, plannedWidth: null, planWidth: null, planCode: null, plannedSource: null };
    const kind = input.touched ? input.kind : 'auto';
    if (kind === 'neighbour') {
      return { ...base, kind: 'neighbour', auto: false, roadKey: null, roadName: null, width: null, widthSource: null };
    }
    if (kind === 'waterway') {
      const w = input.waterWidth ?? null;
      return { ...base, kind: 'waterway', auto: false, roadKey: null, roadName: null, width: w, widthSource: w === null ? null : 'user' };
    }
    let road: RoadFeature | null;
    let roadKey: string;
    if (kind === 'auto') {
      const m = autoMatch(idx.roads, a, b);
      if (!m) {
        return { ...base, kind: 'neighbour', auto: true, roadKey: null, roadName: null, width: null, widthSource: null };
      }
      road = m.road;
      roadKey = m.road.id;
    } else if (input.roadKey) {
      roadKey = input.roadKey;
      road = idx.byId.get(input.roadKey) ?? null;
    } else {
      road = (autoMatch(idx.roads, a, b) ?? nearestRoad(idx.roads, a, b))?.road ?? null;
      roadKey = road ? road.id : userRoadKey(corner.id);
    }
    // Only a register road with a legal width may pre-fill; a base-map road gives its name only.
    const registerWidth = road?.register && road.width !== null ? road.width : null;
    const userWidth = inputs.roadWidths[roadKey];
    const width = userWidth ?? registerWidth;
    const plan = plannedRoadFor(road?.name ?? null);
    // A stored planned width of 0 means the user cleared it: no widening.
    const userPlanned = inputs.plannedWidths[roadKey];
    const plannedWidth = userPlanned !== undefined ? (userPlanned > 0 ? userPlanned : null) : (plan?.width ?? null);
    return {
      ...base,
      kind: 'road',
      auto: kind === 'auto',
      road,
      roadKey,
      // The engine writes this name into its sentences, so it gets the English name where one is known.
      roadName: shownRoadName(road?.name ?? null),
      registerWidth,
      width: width ?? null,
      widthSource: userWidth !== undefined ? 'user' : registerWidth !== null ? 'register' : null,
      plannedWidth,
      planWidth: plan?.width ?? null,
      planCode: plan?.code ?? null,
      plannedSource: userPlanned !== undefined ? 'user' : plan ? 'plan' : null,
    };
  });
  const counts = new Map<string, number>();
  for (const d of details) if (d.roadKey) counts.set(d.roadKey, (counts.get(d.roadKey) ?? 0) + 1);
  return details.map((d) => ({ ...d, edgesOnRoad: d.roadKey ? (counts.get(d.roadKey) ?? 1) : 0 }));
}

/** Plain resolved input for one engine evaluation. */
export function resolveCase(inputs: CaseInputs, site: SiteData): EngineInput {
  const edges: ResolvedEdge[] = resolveEdges(inputs, site).map((d) => ({
    kind: d.kind,
    roadKey: d.roadKey,
    roadName: d.roadName,
    width: d.width,
    widthSource: d.widthSource,
    plannedWidth: d.plannedWidth,
  }));
  return {
    plot: inputs.plot.map((c) => [c.at[0], c.at[1]]),
    edges,
    buildingType: inputs.buildingType,
    floorHeight: inputs.floorHeight,
    roofAllowance: inputs.roofAllowance,
    bonusPct: inputs.bonusPct,
    bonusRoute: inputs.bonusRoute,
    sellableShare: inputs.sellableShare,
    countParking: inputs.countParking,
    fireLanePlanted: inputs.fireLanePlanted,
    avgUnit: inputs.avgUnit,
  };
}

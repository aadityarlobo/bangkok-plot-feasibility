// Real site data and links for the sweep: cases are built as the app builds them (CaseInputs through
// resolveCase), so every case can be written as a link that reopens exactly the same engine input.

import { readFileSync } from 'node:fs';
import type { BonusPct, BonusRoute, BuildingType, CaseInputs, EdgeInput, EngineInput, LngLat, SiteData, Aim } from '../../../types';
import { DEFAULT_INPUTS } from '../../../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../../../data/parse';
import { resolveCase, resolveEdges } from '../../../data/resolve';
import { makeProjection } from '../../../data/geo';
import { decodeHash, encodeCase, inputsFromLink } from '../../../state/urlHash';
import { snapToLinkGrid } from '../../../state/plotEdits';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../../../data/baked/${name}.json`, import.meta.url), 'utf8'));

export const SITE_DATA: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

/** The example plot (ui/examplePlot.ts), as its share link. */
export const EXAMPLE_LINK =
  '#v=1&d=2026-12-07&g=bkk2556&p=1005769560,137364410;-392,3777;-3763,-116;335,-2271;343,-1916&e=r@main:642=15^16;n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';

/** The example before 8 Dec, when its west side crossed a kept building by 99 sq m (DECISIONS 59); it must still open. */
export const OLD_EXAMPLE_LINK =
  '#v=1&d=2026-12-07&g=bkk2556&p=1005769560,137364410;-392,3777;-3799,-103;-79,-2825;793,-1375&e=r@main:642=15^16;n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';

/** The case a link opens, as the app opens it. */
export function caseFromLink(hash: string): CaseInputs {
  const d = decodeHash(hash);
  if (!d?.ok) throw new Error('bad link');
  return inputsFromLink(d.link, SITE_DATA);
}

export function linkOf(inputs: CaseInputs): string {
  return `#${encodeCase(inputs, resolveEdges(inputs, SITE_DATA), '2026-12-07')}`;
}

export const engineInput = (inputs: CaseInputs): EngineInput => resolveCase(inputs, SITE_DATA);

export type EdgeSpec = { kind: 'road'; road: string; width: number; planned?: number | null } | { kind: 'neighbour' } | { kind: 'water'; width: number };

export interface Settings {
  buildingType: BuildingType;
  floorHeight: number;
  roofAllowance: number;
  bonusPct: BonusPct;
  bonusRoute: BonusRoute;
  sellableShare: number;
  countParking: boolean;
  fireLanePlanted: boolean;
  avgUnit: number;
  /** What the designs aim for (absent: the most floor area). */
  aim?: Aim;
}

/**
 * A case from local metres around a centre: corners snapped to the link grid, every edge set by hand.
 * Edges on the same named road share one road key (named after the first corner on that road).
 */
export function caseOf(centre: LngLat, pts: [number, number][], edges: EdgeSpec[], settings: Partial<Settings> = {}): CaseInputs {
  const proj = makeProjection(centre);
  const plot = pts.map((p, i) => ({ id: `c${i}`, at: snapToLinkGrid(proj.toLngLat(p)) }));
  const keyOf = new Map<string, string>();
  const edgeInputs: Record<string, EdgeInput> = {};
  const roadWidths: Record<string, number> = {};
  const plannedWidths: Record<string, number> = {};
  edges.forEach((e, i) => {
    const id = `c${i}`;
    if (e.kind === 'neighbour') edgeInputs[id] = { kind: 'neighbour', touched: true, roadKey: null };
    else if (e.kind === 'water') edgeInputs[id] = { kind: 'waterway', touched: true, roadKey: null, waterWidth: e.width };
    else {
      let key = keyOf.get(e.road);
      if (!key) {
        key = `user:${id}`;
        keyOf.set(e.road, key);
        roadWidths[key] = e.width;
        plannedWidths[key] = e.planned ?? 0;
      }
      edgeInputs[id] = { kind: 'road', touched: true, roadKey: key };
    }
  });
  return { ...DEFAULT_INPUTS, ...settings, plot, edges: edgeInputs, roadWidths, plannedWidths };
}

/** Same case with other settings. */
export const withSettings = (c: CaseInputs, s: Partial<Settings>): CaseInputs => ({ ...c, ...s });

/** Same case with every road of the given key at a new width. */
export function withRoadWidth(c: CaseInputs, key: string, width: number): CaseInputs {
  return { ...c, roadWidths: { ...c.roadWidths, [key]: width } };
}

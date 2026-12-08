// The case in the URL hash, compact and versioned (SPEC 3 and 15.A.6). The link stores every
// resolved value (edge kinds and widths, including register widths) and the data and plan versions,
// so it reopens the same case even after the site data changes.
//
// Format: #v=1&d=<data date>&g=<plan>&p=<corners>&e=<edges>&t=..&f=..&r=..&b=..&br=..&s=..&k=..&fl=..&u=..
//   corners: first corner as lon,lat in 1e-7 degrees, then deltas; joined by ';'
//   edges:   per edge: kind letter (r road, n neighbour, w waterway), '!' if set by hand,
//            '@' road key ('u<i>' for a road found in no data, named after corner i), '=' width,
//            '^' planned width of a road edge ('^-' when the road has none)
//   optional, written only when not the default (a link without them opens as before):
//            a=s  aim for the most sellable area;  ud=<m>  useful floor depth set by hand

import type { Aim, BonusPct, BonusRoute, BuildingType, CaseInputs, EdgeInput, LngLat, SiteData } from '../types';
import { DEFAULT_INPUTS } from '../types';
import { MODEL } from '../rules';
import { resolveEdges, userRoadKey, type EdgeDetail } from '../data/resolve';
import { cornersFrom, LINK_GRID_PER_DEGREE } from './plotEdits';

export const LINK_FORMAT = '1';
/** Bangkok Comprehensive Plan 2013 (B.E. 2556). */
export const PLAN_VERSION = 'bkk2556';

/** Corners are stored on the store's own grid (plotEdits.snapToLinkGrid), so a link reopens identical corners. */
const SCALE = LINK_GRID_PER_DEGREE;
const BONUSES: readonly BonusPct[] = [0, 5, 10, 15, 20];
const ROUTES: Record<string, BonusRoute> = { n: 'none', a: 'affordable', w: 'water', g: 'green' };
const TYPES: Record<string, BuildingType> = { c: 'condo', o: 'office' };
const AIMS: Record<string, Aim> = { f: 'floorArea', s: 'sellable' };
const KINDS = { r: 'road', n: 'neighbour', w: 'waterway' } as const;
type LinkKind = (typeof KINDS)[keyof typeof KINDS];

const letterOf = <T extends string>(map: Record<string, T>, v: T): string => Object.keys(map).find((k) => map[k] === v) ?? '';
const trim = (n: number, dp: number): string => String(Number(n.toFixed(dp)));

export function encodeCase(inputs: CaseInputs, details: readonly EdgeDetail[], dataVersion: string): string {
  const parts: [string, string][] = [
    ['v', LINK_FORMAT],
    ['d', dataVersion],
    ['g', PLAN_VERSION],
  ];
  const { plot } = inputs;
  if (plot.length >= 3 && details.length === plot.length) {
    let px = 0;
    let py = 0;
    const pts = plot.map((c, i) => {
      const x = Math.round(c.at[0] * SCALE);
      const y = Math.round(c.at[1] * SCALE);
      const out = i === 0 ? `${x},${y}` : `${x - px},${y - py}`;
      px = x;
      py = y;
      return out;
    });
    const ids = plot.map((c) => c.id);
    const edges = details.map((d, i) => {
      const touched = inputs.edges[d.cornerId]?.touched ?? false;
      let token = letterOf(KINDS, d.kind) + (touched ? '!' : '');
      if (d.roadKey) {
        const user = d.roadKey.startsWith('user:') ? ids.indexOf(d.roadKey.slice(5)) : -2;
        token += `@${user === -2 ? d.roadKey : `u${user >= 0 ? user : i}`}`;
      }
      if (d.width !== null) token += `=${trim(d.width, 2)}`;
      if (d.kind === 'road') token += `^${d.plannedWidth === null ? '-' : trim(d.plannedWidth, 2)}`;
      return token;
    });
    parts.push(['p', pts.join(';')], ['e', edges.join(';')]);
  }
  parts.push(
    ['t', letterOf(TYPES, inputs.buildingType)],
    ['f', trim(inputs.floorHeight, 2)],
    ['r', trim(inputs.roofAllowance, 2)],
    ['b', String(inputs.bonusPct)],
    ['br', letterOf(ROUTES, inputs.bonusRoute)],
    ['s', String(Math.round(inputs.sellableShare * 100))],
    ['k', inputs.countParking ? '1' : '0'],
    ['fl', inputs.fireLanePlanted ? '1' : '0'],
    ['u', trim(inputs.avgUnit, 1)],
  );
  if (inputs.aim !== DEFAULT_INPUTS.aim) parts.push(['a', letterOf(AIMS, inputs.aim)]);
  if (inputs.usefulDepth !== null) parts.push(['ud', trim(inputs.usefulDepth, 1)]);
  return parts.map(([k, v]) => `${k}=${v}`).join('&');
}

interface LinkEdge {
  kind: LinkKind;
  touched: boolean;
  /** Road key; user keys hold the index of the corner they are named after. */
  roadKey: string | null;
  userIndex: number | null;
  width: number | null;
  /** Planned width of a road edge; null when none, undefined when the link did not say. */
  planned: number | null | undefined;
}

export interface DecodedLink {
  points: LngLat[];
  edges: LinkEdge[];
  settings: Omit<CaseInputs, 'plot' | 'edges' | 'roadWidths' | 'plannedWidths'>;
  dataVersion: string;
}

export type DecodeResult = { ok: true; link: DecodedLink } | { ok: false; reason: string };

const BAD = 'This link could not be read, so the map starts empty.';

function inRange(v: string | undefined, min: number, max: number): number | null {
  if (v === undefined || !/^-?\d+(\.\d+)?$/.test(v)) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
}

function decodeEdge(token: string): LinkEdge | null {
  const m = /^([rnw])(!?)(?:@(u\d+|[a-z]+:[\w.-]+))?(?:=(\d+(?:\.\d+)?))?(?:\^(-|\d+(?:\.\d+)?))?$/.exec(token);
  if (!m) return null;
  const kind = KINDS[m[1] as keyof typeof KINDS];
  const key = m[3] ?? null;
  const userIndex = key?.startsWith('u') && /^u\d+$/.test(key) ? Number(key.slice(1)) : null;
  const planned = m[5] === undefined ? undefined : m[5] === '-' ? null : Number(m[5]);
  return { kind, touched: m[2] === '!', roadKey: userIndex === null ? key : null, userIndex, width: m[4] === undefined ? null : Number(m[4]), planned };
}

export function decodeHash(hash: string): DecodeResult | null {
  const raw = hash.replace(/^#/, '');
  if (!raw) return null;
  const q = new Map<string, string>();
  for (const pair of raw.split('&')) {
    const at = pair.indexOf('=');
    if (at > 0) q.set(pair.slice(0, at), pair.slice(at + 1));
  }
  if (q.get('v') !== LINK_FORMAT) return { ok: false, reason: 'This link was made by an older version of the tool, so the map starts empty.' };
  if (q.get('g') !== PLAN_VERSION) return { ok: false, reason: 'This link was made for a different city plan, so the map starts empty.' };

  const floorHeight = inRange(q.get('f'), 2.8, 4.5);
  const roofAllowance = inRange(q.get('r'), 0, 6);
  const bonus = inRange(q.get('b'), 0, 20);
  const sellable = inRange(q.get('s'), 50, 90);
  const avgUnit = inRange(q.get('u'), 25, 200);
  const buildingType = TYPES[q.get('t') ?? ''];
  const bonusRoute = ROUTES[q.get('br') ?? ''];
  const flags = [q.get('k'), q.get('fl')];
  // Optional parts (added with the aim): absent means the default, present must be valid.
  const aimText = q.get('a');
  const aim = aimText === undefined ? DEFAULT_INPUTS.aim : AIMS[aimText];
  const depthText = q.get('ud');
  const usefulDepth = depthText === undefined ? null : inRange(depthText, MODEL.usefulDepthMin, MODEL.usefulDepthMax);
  const bonusPct = BONUSES.find((b) => b === bonus);
  if (floorHeight === null || roofAllowance === null || sellable === null || avgUnit === null || !buildingType || !bonusRoute || bonusPct === undefined || flags.some((f) => f !== '0' && f !== '1') || !aim || (depthText !== undefined && usefulDepth === null)) {
    return { ok: false, reason: BAD };
  }

  const points: LngLat[] = [];
  const edges: LinkEdge[] = [];
  const p = q.get('p');
  if (p !== undefined) {
    let x = 0;
    let y = 0;
    for (const [i, pair] of p.split(';').entries()) {
      const m = /^(-?\d+),(-?\d+)$/.exec(pair);
      if (!m) return { ok: false, reason: BAD };
      x = i === 0 ? Number(m[1]) : x + Number(m[1]);
      y = i === 0 ? Number(m[2]) : y + Number(m[2]);
      points.push([x / SCALE, y / SCALE]);
    }
    for (const token of (q.get('e') ?? '').split(';')) {
      const e = decodeEdge(token);
      if (!e || (e.userIndex !== null && e.userIndex >= points.length)) return { ok: false, reason: BAD };
      edges.push(e);
    }
    const valid = points.length >= 3 && edges.length === points.length && points.every(([lng, lat]) => Math.abs(lng) <= 180 && Math.abs(lat) <= 90);
    if (!valid) return { ok: false, reason: BAD };
  }

  return {
    ok: true,
    link: {
      points,
      edges,
      dataVersion: q.get('d') ?? '',
      settings: {
        buildingType,
        floorHeight,
        roofAllowance,
        bonusPct,
        bonusRoute,
        sellableShare: sellable / 100,
        countParking: flags[0] === '1',
        fireLanePlanted: flags[1] === '1',
        avgUnit,
        aim,
        usefulDepth,
      },
    },
  };
}

/**
 * Inputs that reproduce a decoded link on the current site data: an edge whose kind or road would
 * now auto-detect differently is fixed to the link's value, and a width that differs from the
 * register is kept as typed.
 */
export function inputsFromLink(link: DecodedLink, site: SiteData): CaseInputs {
  const plot = cornersFrom(link.points);
  const keyOf = (e: LinkEdge): string | null => (e.userIndex !== null ? userRoadKey(plot[e.userIndex].id) : e.roadKey);
  const edges: Record<string, EdgeInput> = {};
  link.edges.forEach((e, i) => {
    if (!e.touched) return;
    const edge: EdgeInput = { kind: e.kind, touched: true, roadKey: e.kind === 'road' ? keyOf(e) : null };
    if (e.kind === 'waterway' && e.width !== null) edge.waterWidth = e.width;
    edges[plot[i].id] = edge;
  });
  const draft: CaseInputs = { ...DEFAULT_INPUTS, ...link.settings, plot, edges, roadWidths: {}, plannedWidths: {} };
  // Fixing one edge can change how the others auto-detect (the nearest-road pass looks at the whole
  // plot), so repeat until every untouched edge resolves as the link says. Each round only fixes edges,
  // so this ends within one round per edge.
  let now = resolveEdges(draft, site);
  for (let round = 0; round <= link.edges.length; round++) {
    let changed = false;
    link.edges.forEach((e, i) => {
      const d = now[i];
      const id = plot[i].id;
      if (!e.touched && !edges[id]?.touched && d && (d.kind !== e.kind || d.roadKey !== keyOf(e))) {
        edges[id] = { kind: e.kind, touched: true, roadKey: e.kind === 'road' ? keyOf(e) : null };
        changed = true;
      }
    });
    if (!changed) break;
    now = resolveEdges({ ...draft, edges: { ...edges } }, site);
  }
  const roadWidths: Record<string, number> = {};
  link.edges.forEach((e, i) => {
    const key = keyOf(e);
    if (e.kind !== 'road' || key === null || e.width === null) return;
    if (now[i]?.registerWidth !== e.width || now[i]?.roadKey !== key) roadWidths[key] = e.width;
  });
  // A planned width that the current plan list would not give is kept; 0 records "none".
  const plannedWidths: Record<string, number> = {};
  link.edges.forEach((e, i) => {
    const key = keyOf(e);
    if (e.kind !== 'road' || key === null || e.planned === undefined) return;
    if (now[i]?.roadKey !== key || now[i]?.planWidth !== e.planned) plannedWidths[key] = e.planned ?? 0;
  });
  return { ...draft, edges, roadWidths, plannedWidths };
}


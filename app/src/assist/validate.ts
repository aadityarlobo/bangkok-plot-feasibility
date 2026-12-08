// Every action the assistant sends is checked here, against a strict shape and the same bounds the
// panels use, before anything changes. Anything else is dropped and reported as not understood.

import type { BonusPct, BonusRoute, BuildingType, EdgeKind } from '../types';
import type { DesignId } from '../engine';
import { MODEL } from '../rules';
import { MAX_SIDE_M, MIN_SIDE_M } from '../state/roadRect';

/** The bounds of the fields on screen (BuildingSection, PlotSection, RoadsSection). */
export const BOUNDS = {
  floorHeight: [2.8, 4.5],
  side: [MIN_SIDE_M, MAX_SIDE_M],
  deedSqm: [1, 100000],
  rai: [0, 999],
  ngan: [0, 3],
  wah: [0, 99.9],
  roadWidth: [MODEL.roadWidthMin, MODEL.roadWidthMax],
} as const;

export type Action =
  | { type: 'building_type'; value: BuildingType }
  | { type: 'floor_height'; metres: number }
  | { type: 'bonus'; percent: BonusPct; route: Exclude<BonusRoute, 'none'> | 'unchanged' }
  | { type: 'deed_area'; sqm: number; said: string }
  | { type: 'road_sides'; frontage: number | null; depth: number | null }
  | { type: 'road_width'; road: string; metres: number }
  | { type: 'edge_type'; edge: number; kind: EdgeKind }
  | { type: 'choose_design'; design: DesignId }
  | { type: 'compare'; design: DesignId | 'off' }
  | { type: 'view'; value: '2d' | '3d' }
  | { type: 'theme'; value: 'light' | 'dark' }
  | { type: 'load_example' }
  | { type: 'clear_plot' };

export type Checked = { ok: true; action: Action } | { ok: false; why: string };

const DESIGNS = ['A', 'B', 'C', 'D'] as const;
const BONUSES = [0, 5, 10, 15, 20] as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: number, [lo, hi]: readonly [number, number]) => v >= lo - 1e-9 && v <= hi + 1e-9;
const oneDp = (v: number) => Math.round(v * 10) / 10;

function only(o: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(o).every((k) => k === 'type' || keys.includes(k)) && keys.every((k) => k in o);
}

function oneOf<T extends string | number>(v: unknown, list: readonly T[]): v is T {
  return (list as readonly unknown[]).includes(v);
}

function fmt(v: number): string {
  return v.toLocaleString('en-GB', { maximumFractionDigits: 1 });
}

/** Checks one action's shape and bounds; numbers are rounded to what the fields on screen hold. */
export function checkAction(raw: unknown): Checked {
  if (!isObj(raw) || typeof raw.type !== 'string') return { ok: false, why: 'an unknown request' };
  const o = raw;
  const bad = (why: string): Checked => ({ ok: false, why });
  switch (o.type) {
    case 'building_type':
      if (!only(o, ['value']) || !oneOf(o.value, ['condo', 'office'] as const)) return bad('a building type');
      return { ok: true, action: { type: 'building_type', value: o.value } };
    case 'floor_height': {
      if (!only(o, ['metres']) || !num(o.metres)) return bad('a floor height');
      const m = oneDp(o.metres);
      if (!within(m, BOUNDS.floorHeight)) return bad(`a floor height of ${fmt(o.metres)} m (2.8 to 4.5 m)`);
      return { ok: true, action: { type: 'floor_height', metres: m } };
    }
    case 'bonus':
      if (!only(o, ['percent', 'route']) || !oneOf(o.percent, BONUSES) || !oneOf(o.route, ['affordable', 'water', 'green', 'unchanged'] as const)) return bad('a floor area bonus (0, 5, 10, 15 or 20%)');
      return { ok: true, action: { type: 'bonus', percent: o.percent, route: o.route } };
    case 'deed_area_sqm': {
      if (!only(o, ['sqm']) || !num(o.sqm)) return bad('a deed area');
      const sqm = oneDp(o.sqm);
      if (!within(sqm, BOUNDS.deedSqm)) return bad(`a deed area of ${fmt(o.sqm)} sq m`);
      return { ok: true, action: { type: 'deed_area', sqm, said: `${fmt(sqm)} sq m` } };
    }
    case 'deed_area_thai': {
      if (!only(o, ['rai', 'ngan', 'wah']) || !num(o.rai) || !num(o.ngan) || !num(o.wah)) return bad('a deed area');
      const { rai, ngan } = o;
      const wah = oneDp(o.wah);
      if (!Number.isInteger(rai) || !Number.isInteger(ngan) || !within(rai, BOUNDS.rai) || !within(ngan, BOUNDS.ngan) || !within(wah, BOUNDS.wah)) {
        return bad(`a deed area of ${fmt(o.rai)} rai ${fmt(o.ngan)} ngan ${fmt(o.wah)} sq wah`);
      }
      const sqm = oneDp(rai * 1600 + ngan * 400 + wah * 4);
      if (!within(sqm, BOUNDS.deedSqm)) return bad('a deed area of zero');
      return { ok: true, action: { type: 'deed_area', sqm, said: `${rai} rai ${ngan} ngan ${fmt(wah)} sq wah` } };
    }
    case 'road_sides': {
      if (!only(o, ['frontage', 'depth'])) return bad('a frontage or depth');
      const side = (v: unknown): number | null | undefined => (v === null ? null : num(v) && within(oneDp(v), BOUNDS.side) ? oneDp(v) : undefined);
      const frontage = side(o.frontage);
      const depth = side(o.depth);
      if (frontage === undefined || depth === undefined || (frontage === null && depth === null)) return bad(`a frontage or depth (${MIN_SIDE_M} to ${fmt(MAX_SIDE_M)} m)`);
      return { ok: true, action: { type: 'road_sides', frontage, depth } };
    }
    case 'road_width': {
      if (!only(o, ['road', 'metres']) || typeof o.road !== 'string' || !/^R\d{1,2}$/.test(o.road) || !num(o.metres)) return bad('a road width');
      const m = oneDp(o.metres);
      if (!within(m, BOUNDS.roadWidth)) return bad(`a road width of ${fmt(o.metres)} m (${BOUNDS.roadWidth[0]} to ${BOUNDS.roadWidth[1]} m)`);
      return { ok: true, action: { type: 'road_width', road: o.road, metres: m } };
    }
    case 'edge_type':
      if (!only(o, ['edge', 'kind']) || !num(o.edge) || !Number.isInteger(o.edge) || o.edge < 1 || !oneOf(o.kind, ['road', 'neighbour', 'waterway', 'auto'] as const)) return bad('an edge type');
      return { ok: true, action: { type: 'edge_type', edge: o.edge, kind: o.kind } };
    case 'choose_design':
      if (!only(o, ['design']) || !oneOf(o.design, DESIGNS)) return bad('a design');
      return { ok: true, action: { type: 'choose_design', design: o.design } };
    case 'compare':
      if (!only(o, ['design']) || !oneOf(o.design, [...DESIGNS, 'off'] as const)) return bad('a design to compare');
      return { ok: true, action: { type: 'compare', design: o.design } };
    case 'view':
      if (!only(o, ['value']) || !oneOf(o.value, ['2d', '3d'] as const)) return bad('a view');
      return { ok: true, action: { type: 'view', value: o.value } };
    case 'theme':
      if (!only(o, ['value']) || !oneOf(o.value, ['light', 'dark'] as const)) return bad('a theme');
      return { ok: true, action: { type: 'theme', value: o.value } };
    case 'load_example':
    case 'clear_plot':
      if (!only(o, [])) return bad('a plot request');
      return { ok: true, action: { type: o.type } };
    default:
      return bad('an unknown request');
  }
}

export interface AssistReply {
  actions: unknown[];
  reply: string;
}

/** The reply from /api/assist, checked for shape; the reply text is kept as plain text, cut to 600 characters. */
export function readReply(v: unknown): AssistReply | null {
  if (!isObj(v) || !Array.isArray(v.actions) || typeof v.reply !== 'string') return null;
  const reply = v.reply.trim();
  // A model asked for an empty reply sometimes writes the quote marks themselves.
  return { actions: v.actions.slice(0, 12), reply: /^["'“”]{0,2}$/.test(reply) ? '' : reply.slice(0, 600) };
}

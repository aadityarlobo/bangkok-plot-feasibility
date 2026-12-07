// "From the road" on the real baked data: the start snaps to the right road line, the frontage follows it,
// and the rectangle's first edge resolves to that same road by the app's own automatic rule (resolveEdges),
// for a road with a legal width and for one without.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CaseInputs, LngLat, RoadFeature, SiteData } from '../types';
import { DEFAULT_INPUTS } from '../types';
import { parseBuildings, parseNeighbours, parseRoadAreas, parseRoads, parseStations, parseZone } from '../data/parse';
import { makeProjection } from '../data/geo';
import { resolveEdges } from '../data/resolve';
import { inZone } from '../state/drawCheck';
import { cornersFrom } from '../state/plotEdits';
import { frameFrom, lengthBetween, rectCorners } from '../state/roadRect';
import { buildSnapIndex, followRoad, roadTrack, snapToRoad } from './snap';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: parseBuildings(baked('buildings')),
  stations: parseStations(baked('stations')),
};
const roadAreas = parseRoadAreas(baked('road_areas'));
const index = buildSnapIndex(site, roadAreas);

/** A point `off` metres to one side of the middle of a road's longest centreline segment, and the segment's direction. */
function beside(road: RoadFeature, off: number, side: 1 | -1): { raw: LngLat; along: [number, number]; origin: LngLat } | null {
  let best: { a: LngLat; b: LngLat; len: number } | null = null;
  for (const line of road.lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const len = makeProjection(line[i]).toXY(line[i + 1]);
      const l = Math.hypot(len[0], len[1]);
      if (!best || l > best.len) best = { a: line[i], b: line[i + 1], len: l };
    }
  }
  if (!best || best.len < 60) return null;
  const mid: LngLat = [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2];
  const p = makeProjection(mid);
  const [bx, by] = p.toXY(best.b);
  const ux = bx / Math.hypot(bx, by);
  const uy = by / Math.hypot(bx, by);
  return { raw: p.toLngLat([-uy * off * side, ux * off * side]), along: [ux, uy], origin: mid };
}

interface Pulled {
  plot: LngLat[];
  roadId: string;
  kind: string;
}

/** Start beside a road, pull a frontage of about `f` m along it and a depth of `d` m, as the tool does. */
function pull(road: RoadFeature, side: 1 | -1, f = 20, d = 30): Pulled | null {
  const off = (road.width ?? road.surface ?? 6) / 2 + 0.6;
  const b = beside(road, off, side);
  if (!b) return null;
  const start = snapToRoad(index, b.raw, 6);
  if (!start || start.road !== road) return null;
  const track = roadTrack(index, start);
  const p = makeProjection(start.at);
  const end = followRoad(track, p.toLngLat([b.along[0] * f, b.along[1] * f]));
  const frame = frameFrom(start.at, end.at, track.inward);
  if (!frame) return null;
  return { plot: rectCorners(frame, lengthBetween(start.at, end.at), d), roadId: road.id, kind: start.kind };
}

function firstEdgeRoad(plot: LngLat[]): string | null {
  const inputs: CaseInputs = { ...DEFAULT_INPUTS, plot: cornersFrom(plot) };
  const e = resolveEdges(inputs, site)[0];
  return e.kind === 'road' ? e.roadKey : null;
}

describe('from the road, on the baked data', () => {
  const soi49 = site.roads.find((r) => r.name?.startsWith('ถนนสุขุมวิท 49 (ซอยกลาง)'));
  const narrow = site.roads.find((r) => r.width === 6 && r.name === 'สุขุมวิท49/4 (อรรคภัทร)');

  it('starts on the legal road line of Sukhumvit Soi 49 (15 m), and its first edge resolves to Soi 49', () => {
    expect(soi49?.width).toBe(15);
    const r = pull(soi49 as RoadFeature, 1);
    expect(r).not.toBeNull();
    expect(r?.kind).toBe('road-line');
    expect(firstEdgeRoad((r as Pulled).plot)).toBe(soi49?.id);
  });

  it('does the same on a 6 m soi', () => {
    const r = pull(narrow as RoadFeature, -1);
    expect(r?.kind).toBe('road-line');
    expect(firstEdgeRoad((r as Pulled).plot)).toBe(narrow?.id);
  });

  it('the start lands exactly half the legal width from the centreline', () => {
    const b = beside(soi49 as RoadFeature, 9, 1);
    const s = snapToRoad(index, (b as { raw: LngLat }).raw, 6);
    const [x, y] = makeProjection((b as { origin: LngLat }).origin).toXY((s as { at: LngLat }).at);
    expect(Math.hypot(x, y)).toBeCloseTo(7.5, 3);
  });

  it('follows the same road edge when the pointer leaves the road, on the same side', () => {
    const b = beside(soi49 as RoadFeature, 8.1, 1) as { raw: LngLat; along: [number, number]; origin: LngLat };
    const start = snapToRoad(index, b.raw, 6);
    const track = roadTrack(index, start as NonNullable<typeof start>);
    const p = makeProjection(b.origin);
    // 25 m along the road, and 40 m off it into the block, and 30 m across to the far side.
    const inBlock = followRoad(track, p.toLngLat([b.along[0] * 25 - b.along[1] * 40, b.along[1] * 25 + b.along[0] * 40]));
    const farSide = followRoad(track, p.toLngLat([b.along[0] * 25 + b.along[1] * 30, b.along[1] * 25 - b.along[0] * 30]));
    for (const end of [inBlock, farSide]) {
      const [x, y] = p.toXY(end.at);
      // On the line 7.5 m to the start's side of the centreline, about 25 m along.
      expect(-x * b.along[1] + y * b.along[0]).toBeCloseTo(7.5, 1);
      expect(x * b.along[0] + y * b.along[1]).toBeGreaterThan(20);
    }
  });

  it('refuses to start where no road is within reach', () => {
    // The middle of a large building block, far from any road line.
    const big = [...site.buildings].filter((x) => x.rings[0].length > 4).sort((a, z) => z.rings[0].length - a.rings[0].length)[0];
    const c = big.rings[0].reduce<[number, number]>((s, q) => [s[0] + q[0] / big.rings[0].length, s[1] + q[1] / big.rings[0].length], [0, 0]);
    const hit = snapToRoad(index, c, 3);
    if (hit) expect(hit.distance).toBeLessThanOrEqual(3);
    expect(snapToRoad(index, [100.0, 13.0], 20)).toBeNull();
  });

  it('a road with no legal width: starts on the surveyed surface edge, and its first edge resolves to that road', () => {
    const tried: string[] = [];
    let found: Pulled | null = null;
    for (const road of site.roads) {
      if (road.width !== null || !road.name) continue;
      for (const side of [1, -1] as const) {
        const r = pull(road, side);
        if (!r || r.kind !== 'road-edge' || !r.plot.every((q) => inZone(q, site.zone))) continue;
        tried.push(road.id);
        if (firstEdgeRoad(r.plot) === road.id) {
          found = r;
          break;
        }
      }
      if (found) break;
    }
    expect(found).not.toBeNull();
    expect(firstEdgeRoad((found as Pulled).plot)).toBe((found as Pulled).roadId);
  });

  it('across the zone, the first edge resolves to the road it was pulled from (sweep)', () => {
    let withWidth = 0;
    let withWidthOk = 0;
    let without = 0;
    let withoutOk = 0;
    const misses: string[] = [];
    for (const road of site.roads) {
      for (const side of [1, -1] as const) {
        const r = pull(road, side);
        if (!r || !r.plot.every((q) => inZone(q, site.zone))) continue;
        const ok = firstEdgeRoad(r.plot) === road.id;
        if (road.width !== null) {
          withWidth++;
          if (ok) withWidthOk++;
        } else {
          without++;
          if (ok) withoutOk++;
        }
        if (!ok) misses.push(`${road.id} ${road.name ?? '(no name)'} ${r.kind}`);
      }
    }
    console.log(`first edge resolves to the pulled road: legal width ${withWidthOk}/${withWidth}, no legal width ${withoutOk}/${without}`);
    if (misses.length) console.log(`misses: ${misses.slice(0, 12).join('; ')}`);
    expect(withWidth).toBeGreaterThan(20);
    expect(withWidthOk / withWidth).toBeGreaterThan(0.9);
    expect(without).toBeGreaterThan(10);
    expect(withoutOk / without).toBeGreaterThan(0.8);
  });
});

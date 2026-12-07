// Push a design (SPEC 6, 15.A.8, 15.G): add or remove floors and scale every plate about the ground
// plate's centroid. The pushed design is re-classed from its own height and floor area and re-checked
// under the rules of that class; rows may fail and say by how much.
//
// Interpretation, logged: plate scale is a linear scale (0.6 to 1.1) of the outline, so area scales by
// its square. Added floors repeat the top floor's plate.

import { MODEL } from '../rules';
import type { LngLat } from '../types';
import { finishDesign } from './checks';
import { buildEnv } from './env';
import { mpolyPoints, polyPoints, ringCentroid, scalePoly } from './geom';
import type { Poly, Pt } from './geom';
import { heightModel } from './height';
import type { Design, EngineResult, PushRequest } from './types';


/** Re-check a design after a push. Returns null when the result or design is not available, or on a geometry failure. */
export function pushDesign(result: EngineResult, designId: Design['id'], push: PushRequest): Design | null {
  try {
    return pushChecked(result, designId, push);
  } catch {
    return null;
  }
}

function pushChecked(result: EngineResult, designId: Design['id'], push: PushRequest): Design | null {
  const base = result.designs.find((d) => d.id === designId);
  if (result.status !== 'ok' || !base || !base.available || base.floors.length === 0) return null;
  const site = { zone: { code: '', far: 0, osr: 0, polygons: [] }, neighbours: [], stations: result.stations };
  const env = buildEnv(result.input, site);
  const toLocal = (p: LngLat): Pt => env.ctx.proj.toLocal(p);
  const plates: Poly[] = base.floors.map((f) => f.polygons[0].map((r) => r.map(toLocal)));
  const count = Math.max(1, base.floorsCount + (Number.isFinite(push.floorsDelta) ? Math.round(push.floorsDelta) : 0));
  const scale = Math.min(MODEL.plateScaleMax, Math.max(MODEL.plateScaleMin, Number.isFinite(push.plateScale) ? push.plateScale : 1));
  // A push that changes nothing is the offered design itself, not a rebuild from its rounded outlines.
  if (count === base.floorsCount && Math.abs(scale - 1) < 1e-9) return base;
  const centre = ringCentroid(plates[0][0]);
  const floors = Array.from({ length: count }, (_, k) => scalePoly(plates[Math.min(k, plates.length - 1)], centre, scale));
  const hm = heightModel(env.ctx, polyPoints(floors[0]).length ? mpolyPoints(floors) : env.ctx.ring);
  const design = finishDesign(env, {
    id: base.id,
    name: base.name,
    track: base.track,
    floors,
    podiumFloors: Math.min(base.podiumFloors, count),
    stop: null,
    hm,
    reasons: [],
    notes: [],
    pushed: { floorsDelta: count - base.floorsCount, plateScale: scale },
  });
  const notes: string[] = [];
  if (design.highRise !== base.highRise || design.extraLarge !== base.extraLarge) {
    notes.push(`Re-classed as ${design.classLabel.toLowerCase()} after the push, so it is checked under ${design.highRise || design.extraLarge ? 'the high-rise and extra-large rules' : 'the low-rise rules'}.`);
  }
  return { ...design, notes };
}

// Fifty fixed plots, every displayed number of every design and track, held in a snapshot. This guards the
// speed work of break-test defect 5: an optimisation must leave every shown figure exactly as it was.
// A change that is meant to move the numbers (a rule fix) updates the snapshot in the same change, and says so.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import type { EngineResult } from '../types';
import { SITE } from './kit';
import { snapshotPlots } from './plots';

/** Every displayed figure, in a compact form. */
export function digest(r: EngineResult): unknown {
  if (r.status !== 'ok' || !r.tracks) return { status: r.status, problems: r.problems.map((p) => p.code) };
  return {
    plot: r.plot?.area,
    tracks: [r.tracks.tower, r.tracks.lowrise].map((t) => ({
      allowed: t.allowed,
      cap: t.cap,
      footprint: t.footprintArea,
      pieces: t.footprintPieces,
      ground: t.groundPlateArea,
      slices: t.slices.map((s) => s.area).join(' '),
      binding: t.binding.join(' '),
    })),
    designs: r.designs.map((d) => ({
      id: d.id,
      ok: `${d.available}/${d.valid}`,
      floors: d.floors.map((f) => f.area).join(' '),
      gfa: d.floorArea,
      far: d.far,
      h: `${d.height.roofDeck}/${d.height.withRoof}`,
      open: `${d.openProvided}/${d.openRequired}`,
      planted: `${d.plantedProvided}/${d.plantedRequired}`,
      cls: d.classLabel,
      podium: d.podiumFloors,
      fails: d.checklist.filter((c) => c.pass === false).map((c) => c.ruleId).join(' '),
    })),
  };
}

describe('fifty fixed plots', () => {
  it('give exactly the displayed numbers recorded in the snapshot', () => {
    const all = snapshotPlots().map((p) => ({ name: p.name, result: digest(evaluate(p.input, SITE)) }));
    expect(all.filter((p) => (p.result as { status?: string }).status === undefined).length).toBeGreaterThan(30);
    expect(all).toMatchSnapshot();
  }, 600000);
});

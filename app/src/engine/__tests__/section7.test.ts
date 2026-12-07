// One test per row of SPEC.md section 7 that the engine owns. Rows owned by the UI ("plot over a road or
// existing buildings", "bad or old link") need data the engine does not receive and are not tested here.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { interiorPoint } from '../geom';
import type { Pt } from '../geom';
import type { EngineResult } from '../types';
import type { LngLat } from '../../types';
import { SITE, makeInput, neighbour, rect, road, workedExample } from './kit';

const codes = (r: EngineResult): string[] => r.problems.map((p) => p.code);

describe('SPEC 7 edge cases', () => {
  it('fewer than 3 corners: prompt to keep clicking, no result', () => {
    const r = evaluate({ ...workedExample(), plot: workedExample().plot.slice(0, 2), edges: workedExample().edges.slice(0, 2) }, SITE);
    expect(r.status).toBe('invalid');
    expect(codes(r)).toEqual(['too-few-corners']);
    expect(r.problems[0].message).toMatch(/Keep clicking/);
    expect(r.designs).toEqual([]);
  });

  it('self-crossing outline: "The outline crosses itself", no result', () => {
    const r = evaluate(makeInput([[0, 0], [40, 40], [40, 0], [0, 40]], [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(codes(r)).toContain('self-crossing');
    expect(r.problems.find((p) => p.code === 'self-crossing')?.message).toBe('The outline crosses itself.');
    expect(r.tracks).toBeNull();
  });

  it('plot partly outside ย.10-4: refused, naming the zone under the first outside corner', () => {
    const other = SITE.neighbours.find((z) => z.code === 'ย.10-8');
    expect(other).toBeDefined();
    const p = interiorPoint(other?.polygons[0] as unknown as Pt[][]) as LngLat;
    const r = evaluate(makeInput(rect(30, 30), [road(12), neighbour(), neighbour(), neighbour()], {}, p), SITE);
    expect(codes(r)).toContain('outside-zone');
    expect(r.problems.find((x) => x.code === 'outside-zone')?.message).toContain('ย.10-8');
  });

  it('plot outside every known zone: says "not wholly inside ย.10-4"', () => {
    const r = evaluate(makeInput(rect(30, 30), [road(12), neighbour(), neighbour(), neighbour()], {}, [100.4, 13.6]), SITE);
    expect(r.problems.find((x) => x.code === 'outside-zone')?.message).toBe('The plot is not wholly inside ย.10-4.');
  });

  it('no edge on a road: pick the edge; back plots follow clause 52(6), not covered', () => {
    const r = evaluate(makeInput(rect(40, 40), [neighbour(), neighbour(), neighbour(), neighbour()]), SITE);
    expect(codes(r)).toContain('no-road-edge');
    expect(r.problems[0].message).toMatch(/Pick the edge that faces the road/);
    expect(r.problems[0].message).toMatch(/52\(6\)/);
  });

  it('road width missing in the register: the width is required, on that edge', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(null), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.problems).toEqual([expect.objectContaining({ code: 'road-width-missing', edgeIndex: 0 })]);
  });

  it('road under 10 m: tower off with the reason, low-rise designs shown', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(8), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.status).toBe('ok');
    expect(r.tracks?.tower.allowed).toBe(false);
    expect(r.tracks?.tower.reasons[0]).toMatch(/at least 10.00 m wide/);
    const shown = r.designs.filter((d) => d.available && d.valid).map((d) => d.id);
    expect(shown).toEqual(['C', 'D']);
  });

  it('road edge under 12 m long: tower off with the reason', () => {
    const pts: [number, number][] = [[0, 0], [11, 0], [40, 30], [0, 40]];
    const r = evaluate(makeInput(pts, [road(16), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.allowed).toBe(false);
    expect(r.tracks?.tower.reasons[0]).toMatch(/12.00 m of frontage/);
    expect(r.tracks?.lowrise.allowed).toBe(true);
  });

  it('corner plot, two roads: both road edges set back, wider road governs the height', () => {
    const r = evaluate(makeInput(rect(40, 45), [road(20, 'main'), road(8, 'side'), neighbour(), neighbour()]), SITE);
    expect(r.status).toBe('ok');
    expect(r.tracks?.tower.setbacks.slice(0, 2).map((s) => s.distance)).toEqual([6, 6]);
    const low = r.tracks?.lowrise.setbacks ?? [];
    expect(low[0].distance).toBeGreaterThan(0);
    expect(low[1].distance).toBeGreaterThan(0);
    expect(r.tracks?.tower.heightMode).toBe('wider');
    const c = r.designs.find((d) => d.id === 'A');
    expect(c?.checklist.find((x) => x.ruleId === 'B-HEIGHT-2')?.pass).toBe(true);
  });

  it('thin plot where 6 m setbacks leave nothing: tower off, low-rise evaluated', () => {
    const r = evaluate(makeInput(rect(60, 18), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.allowed).toBe(false);
    expect(r.tracks?.tower.reasons[0]).toMatch(/setbacks leave no room/);
    expect(r.tracks?.lowrise.allowed).toBe(true);
  });

  it('dented plot whose footprint splits: all pieces shown, designs on the largest, note', () => {
    // A U-shaped plot: two arms joined by a 10 m strip along the road; tower setbacks split it.
    const pts: [number, number][] = [[0, 0], [70, 0], [70, 50], [45, 50], [45, 10], [25, 10], [25, 50], [0, 50]];
    const r = evaluate(makeInput(pts, [road(16), neighbour(), neighbour(), neighbour(), neighbour(), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.status).toBe('ok');
    expect(r.tracks?.tower.footprintPieces).toBe(2);
    expect(r.notes.map((n) => n.code)).toContain('footprint-split');
    const a = r.designs.find((d) => d.id === 'A');
    expect(a?.available).toBe(true);
    expect(a?.groundCoverage).toBeLessThanOrEqual(Math.max(...(r.tracks?.tower.slices[0] ? [r.tracks.tower.footprintArea] : [0])));
  });

  it('tiny plot (under 100 sq m) and huge plot (over 100,000 sq m) are refused with the limit', () => {
    const tiny = evaluate(makeInput(rect(9, 9), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(codes(tiny)).toContain('plot-too-small');
    expect(tiny.problems.find((p) => p.code === 'plot-too-small')?.message).toMatch(/at least 100 sq m/);
    const huge = evaluate(makeInput(rect(320, 320), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(codes(huge)).toContain('plot-too-large');
    expect(huge.problems.find((p) => p.code === 'plot-too-large')?.message).toMatch(/at most 100,000 sq m/);
  });

  it('floor area cap reached below the slope: floor area row is binding, cap level drawn', () => {
    const r = evaluate(makeInput(rect(42, 42), [road(30), neighbour(), neighbour(), neighbour()]), SITE);
    const a = r.designs.find((d) => d.id === 'A');
    expect(a?.limit?.kind).toBe('cap');
    expect(a?.limitKind).toBe('cap');
    // The cap is met on exact areas; when the floors, each shown to the nearest sq m, add up to less, the sentence says so (8 Dec).
    const shownTotal = a && a.floorArea < (r.tracks?.tower.cap ?? 0) ? ` Each floor is shown to the nearest sq m, so the floors add up to ${a.floorArea.toLocaleString('en-US')} sq m.` : '';
    expect(a?.limit?.sentence).toBe(`The floor area cap of ${(r.tracks?.tower.cap ?? 0).toLocaleString('en-US')} sq m is reached at ${a?.floorsCount} floors.${shownTotal}`);
    expect(a?.floorArea).toBeLessThanOrEqual(r.tracks?.tower.cap ?? 0);
    expect(r.tracks?.tower.capLevel).toEqual({ level: a?.floorsCount, height: Math.round((a?.floorsCount ?? 0) * 3.2 * 10) / 10 });
    expect(r.rules.find((x) => x.ruleId === 'Z-FAR')?.binding).toBe(true);
    expect(r.tracks?.tower.binding).toContain('Z-FAR');
  });

  it('slope reached below the cap: height slope row binding, unused floor area stated', () => {
    const r = evaluate(workedExample(), SITE);
    const row = r.rules.find((x) => x.ruleId === 'B-HEIGHT' && x.track === 'tower');
    expect(row?.binding).toBe(true);
    expect(row?.valueUsed.text).toMatch(/of the cap unused/);
  });

  it('floor area over 30,000 on a road under 18 m: capped at 30,000 with the reason', () => {
    const r = evaluate(makeInput(rect(70, 70), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    expect(r.tracks?.tower.cap).toBe(30000);
    expect(r.notes.some((n) => /Capped at 30,000 sq m/.test(n.message))).toBe(true);
    const wide = evaluate(makeInput(rect(70, 70), [road(18), neighbour(), neighbour(), neighbour()]), SITE);
    expect(wide.tracks?.tower.cap).toBe(Math.floor(8 * 4900));
  });

  it('corner dragged every frame: every frame gives a result or a problem, and the same input gives the same output', () => {
    for (let i = 0; i < 6; i++) {
      const pts: [number, number][] = [[0, 0], [40, 0], [44 + i * 0.37, 41 - i * 0.21], [-3, 44]];
      const input = makeInput(pts, [road(12), neighbour(), neighbour(), neighbour()]);
      const a = evaluate(input, SITE);
      const b = evaluate(input, SITE);
      expect(a.status).toBe('ok');
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});

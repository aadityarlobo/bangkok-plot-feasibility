// The worked example of research/regulations.md section 3, pinned by numbers computed here by hand
// (closed-form trapezoid geometry), not by calling the engine's geometry.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import type { Design, EngineResult } from '../types';
import { SITE, workedExample } from './kit';

// Plot: road frontage 32 m on y = 0, rear 40 m at y = 44.4, sides splay out 4 m each.
const FRONT = 32;
const REAR = 40;
const DEPTH = 44.4;
const W = 12;
const FH = 3.2;
const ROOF = 1.2;
const A = ((FRONT + REAR) / 2) * DEPTH;
const SPLAY = (REAR - FRONT) / 2;
const SIDE_SHIFT = 6 / Math.cos(Math.atan(SPLAY / DEPTH)); // horizontal shift of a sloped side moved 6 m inward
const Y0 = 6;
const Y1 = DEPTH - 6;
/** Width of the tower footprint at height y above the road line. */
const width = (y: number): number => FRONT + (2 * SPLAY * y) / DEPTH - 2 * SIDE_SHIFT;
/** Area of the tower footprint between y = a and y = b. */
const band = (a: number, b: number): number => (b <= a ? 0 : (FRONT - 2 * SIDE_SHIFT) * (b - a) + (SPLAY / DEPTH) * (b * b - a * a));
/** Front of slice k: the slope 2 x (y + W) >= k x FH + roof. */
const sliceFront = (k: number): number => Math.max(Y0, (k * FH + ROOF) / 2 - W);
/** Fire-lane hull of a trapezoid plate from y = a to y = b (Steiner formula with a true circle). */
function laneHull(a: number, b: number): number {
  const wa = width(a);
  const wb = width(b);
  const side = Math.hypot((wb - wa) / 2, b - a);
  return band(a, b) + 6 * (wa + wb + 2 * side) + Math.PI * 36;
}

function independentA(): { yRear: number; floors: number[] } {
  // Smallest rear trim with planted ground (plot - plate - lane) >= 50% of max(0.04 GFA, 0.3 A, 0.3 plate).
  const floorsFor = (yRear: number): number[] => {
    const out: number[] = [];
    for (let k = 1; k < 100; k++) {
      const a = band(sliceFront(k), yRear);
      if (a < 300) break;
      out.push(a);
    }
    return out;
  };
  const ok = (yRear: number): boolean => {
    const f = floorsFor(yRear);
    const gfa = f.reduce((s, x) => s + x, 0);
    const req = Math.max(0.04 * gfa, 0.3 * A, 0.3 * f[0]);
    return A - laneHull(Y0, yRear) >= 0.5 * req && A - f[0] >= req;
  };
  let lo = Y0;
  let hi = Y1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return { yRear: lo, floors: floorsFor(lo) };
}

function independentB(): { n: number; plate: number } {
  let best = { n: 0, plate: 0 };
  for (let n = 1; n < 60; n++) {
    const front = sliceFront(n);
    let rear = Y1;
    const area = (): number => band(front, rear);
    const ok = (): boolean => {
      const a = area();
      const req = Math.max(0.04 * n * a, 0.3 * A, 0.3 * a);
      return A - laneHull(front, rear) >= 0.5 * req && A - a >= req;
    };
    if (!ok()) {
      let lo = front;
      let hi = Y1;
      for (let i = 0; i < 60; i++) {
        rear = (lo + hi) / 2;
        if (ok()) lo = rear;
        else hi = rear;
      }
      rear = lo;
    }
    if (area() < 300) continue;
    if (n * area() > best.n * best.plate) best = { n, plate: area() };
  }
  return best;
}

const result: EngineResult = evaluate(workedExample(), SITE);
const design = (id: string): Design => {
  const d = result.designs.find((x) => x.id === id);
  if (!d) throw new Error(`no design ${id}`);
  return d;
};

describe('worked example (regulations.md section 3)', () => {
  it('evaluates', () => {
    expect(result.status).toBe('ok');
  });

  it('plot area 1,598.4 sq m, shown 1,598.4 and 0-3-99.6', () => {
    expect(A).toBeCloseTo(1598.4, 6);
    // Shown to 0.1 sq m (break-test defect 7), so 8 x the shown area reconciles with the cap.
    expect(result.plot?.area).toBe(Math.round(A * 10) / 10);
    // 1,598.4 / 4 = 399.6 square wah = 0 rai 3 ngan 99.6 wah.
    expect(result.plot?.raiNganWah).toBe('0-3-99.6');
  });

  it('floor area cap 12,787 = 8 x the shown 1,598.4, rounded down', () => {
    // The cap comes from the plot area as shown: 8 x 1,598.4 = 12,787.2, rounded down.
    expect(Math.floor(8 * (Math.round(A * 10) / 10) + 1e-7)).toBe(12787);
    expect(result.tracks?.tower.cap).toBe(12787);
  });

  it('open space required at the cap: 4% of 12,787 = 511.5, shown rounded up to 512', () => {
    const hand = 0.04 * 12787;
    expect(hand).toBeCloseTo(511.48, 2);
    const row = result.rules.find((r) => r.ruleId === 'Z-OSR');
    expect(row?.valueUsed.text).toContain('511.5');
    expect(row?.valueUsed.number).toBe(Math.ceil(hand));
    expect(row?.binding).toBe(true);
    // 30% of the plot is 479.5, smaller.
    expect(result.rules.find((r) => r.ruleId === 'B-OPEN-BKK')?.valueUsed.number).toBe(Math.ceil(0.3 * A));
  });

  it('tower setback 6 m on every edge', () => {
    expect(result.tracks?.tower.setbacks.map((s) => s.distance)).toEqual([6, 6, 6, 6]);
  });

  it('allowed height at the front setback line is 36 m before the roof allowance', () => {
    expect(2 * (6 + W)).toBe(36);
    expect(result.tracks?.tower.heightAtSetbackLine[0].height).toBe(36);
  });

  it('tower footprint is the inset trapezoid, about 776 sq m', () => {
    expect(result.tracks?.tower.footprintArea).toBe(Math.round(band(Y0, Y1)));
    expect(Math.round(band(Y0, Y1))).toBe(776);
  });

  it('slices: full plate to floor 10, floor 11 cut by the roof allowance (35.2 + 1.2 > 36)', () => {
    const slices = result.tracks?.tower.slices ?? [];
    for (let k = 1; k <= slices.length; k++) {
      expect(Math.abs(slices[k - 1].area - band(sliceFront(k), Y1))).toBeLessThanOrEqual(1);
    }
    expect(slices[9].area).toBe(776);
    expect(slices[10].area).toBeLessThan(776);
  });

  it('design A floor table matches the hand computation (rear trim for the planted share, slope steps)', () => {
    const hand = independentA();
    const a = design('A');
    expect(a.available && a.valid).toBe(true);
    expect(a.floorsCount).toBe(hand.floors.length);
    a.floors.forEach((f, k) => {
      // The engine's lane uses a 64-sided polygon (slightly larger than the circle) and keeps half a square metre in hand.
      expect(Math.abs(f.area - hand.floors[k])).toBeLessThanOrEqual(4);
    });
    expect(a.floors.reduce((s, f) => s + f.area, 0)).toBe(a.floorArea);
    expect(a.floors.at(-1)?.runningTotal).toBe(a.floorArea);
    // The slope, not the cap, stops A on this plot.
    expect(a.floorArea).toBeLessThan(12787);
    expect(result.tracks?.tower.capLevel).toBeNull();
    expect(result.rules.find((r) => r.ruleId === 'B-HEIGHT' && r.track === 'tower')?.binding).toBe(true);
  });

  it('design A: open space, planted share and fire lane pass with the lane not counted as planted', () => {
    const a = design('A');
    expect(Math.abs(a.openProvided - (A - a.groundCoverage))).toBeLessThanOrEqual(1);
    expect(a.openRequired).toBe(Math.ceil(0.3 * A));
    expect(a.plantedRequired).toBe(Math.ceil(0.15 * A));
    expect(a.plantedProvided).toBeGreaterThanOrEqual(a.plantedRequired);
    expect(a.fireLane).not.toBeNull();
    for (const row of a.checklist) if (row.pass !== null) expect(row.pass, row.label).toBe(true);
  });

  it('design B: one plate on every floor, the slope-limited best', () => {
    const hand = independentB();
    const b = design('B');
    expect(b.available && b.valid).toBe(true);
    expect(b.floorsCount).toBe(hand.n);
    for (const f of b.floors) expect(Math.abs(f.area - hand.plate)).toBeLessThanOrEqual(4);
  });
});

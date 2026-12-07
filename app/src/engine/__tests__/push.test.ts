// Push a design (SPEC 6, 15.A.8): plus or minus floors and a plate scale; rows may fail and say by how much.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { pushDesign } from '../push';
import type { Design } from '../types';
import { SITE, makeInput, neighbour, rect, road, workedExample } from './kit';

const result = evaluate(workedExample(), SITE);
const failing = (d: Design | null): string[] => (d ? d.checklist.filter((c) => c.pass === false).map((c) => c.ruleId) : []);

describe('pushDesign', () => {
  it('a zero push re-checks to the same valid design', () => {
    const base = result.designs.find((d) => d.id === 'A');
    const same = pushDesign(result, 'A', { floorsDelta: 0, plateScale: 1 });
    expect(same?.valid).toBe(true);
    expect(same?.floorArea).toBe(base?.floorArea);
    expect(same?.floors.map((f) => f.area)).toEqual(base?.floors.map((f) => f.area));
  });

  it('five more floors on A break the height slope, and the row says by how much', () => {
    const d = pushDesign(result, 'A', { floorsDelta: 5, plateScale: 1 });
    expect(d?.floorsCount).toBe((result.designs[0].floorsCount ?? 0) + 5);
    expect(failing(d)).toContain('B-HEIGHT');
    expect(d?.checklist.find((c) => c.ruleId === 'B-HEIGHT')?.note).toMatch(/over the slope/);
  });

  it('a 110% plate breaks the setbacks and the fire lane', () => {
    const d = pushDesign(result, 'B', { floorsDelta: 0, plateScale: 1.1 });
    expect(failing(d)).toEqual(expect.arrayContaining(['B-HR-SB', 'B-FIRE']));
    expect(d?.checklist.find((c) => c.ruleId === 'B-HR-SB')?.note).toMatch(/too close/);
    expect(d?.pushed).toEqual({ floorsDelta: 0, plateScale: 1.1 });
  });

  it('a low-rise pushed past 23 m is re-classed and checked under the high-rise rules, and says why', () => {
    const r = evaluate(makeInput(rect(40, 40), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
    const c = r.designs.find((d) => d.id === 'C');
    expect(c?.highRise).toBe(false);
    const d = pushDesign(r, 'C', { floorsDelta: 1, plateScale: 1 });
    expect(d?.highRise).toBe(true);
    expect(d?.notes.join(' ')).toMatch(/Re-classed as high-rise/);
    expect(failing(d)).toContain('B-HR-SB');
  });

  it('scale and floors are clamped; an unavailable design or invalid result gives null', () => {
    expect(pushDesign(result, 'A', { floorsDelta: -100, plateScale: 5 })?.floorsCount).toBe(1);
    expect(pushDesign(result, 'A', { floorsDelta: 0, plateScale: 5 })?.pushed?.plateScale).toBe(1.1);
    const bad = evaluate({ ...workedExample(), plot: [] , edges: [] }, SITE);
    expect(pushDesign(bad, 'A', { floorsDelta: 1, plateScale: 1 })).toBeNull();
  });

  it('is deterministic', () => {
    const a = pushDesign(result, 'A', { floorsDelta: 2, plateScale: 0.8 });
    const b = pushDesign(result, 'A', { floorsDelta: 2, plateScale: 0.8 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

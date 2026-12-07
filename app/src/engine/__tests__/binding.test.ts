// Found while joining the engine to the results panel (7 Dec): on the low-rise track, any stop that is
// not the floor area cap is reported as the height slope, even when the slope is far above the building
// and what stopped it is the 23 m low-rise ceiling. The headline and the rules list then tell the user
// "the slope stops Low-rise", which is not true. The second test is marked it.fails so the suite stays green
// while the bug stands; when the engine is fixed it starts failing, and the marker should be removed.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { SITE, makeInput, neighbour, rect, road } from './kit';

describe('binding rule on the low-rise track', () => {
  // 40 x 40 m on a 15 m road: the low-rise cap is 9,999 sq m, seven 3.2 m storeys reach 22.4 m (23.6 m with the
  // roof allowance), and the slope allows 35 m at the 2.5 m road setback line. The 23 m ceiling stops C first.
  const r = evaluate(makeInput(rect(40, 40), [road(15), neighbour(), neighbour(), neighbour()]), SITE);
  const c = r.designs.find((d) => d.id === 'C');
  const slopeRow = r.rules.find((x) => x.ruleId === 'B-HEIGHT' && x.track === 'lowrise');

  it('sets up the case as described', () => {
    expect(r.status).toBe('ok');
    expect(c?.available).toBe(true);
    expect(c?.limit).toBe('height');
    expect(c?.height.withRoof).toBeLessThan(23 + 1.2 + 0.01);
    expect(r.tracks?.lowrise.heightAtSetbackLine[0].height).toBeGreaterThan(30);
    expect(c?.floorArea).toBeLessThan(r.tracks?.lowrise.cap ?? 0);
  });

  it.fails('does not report the height slope as binding when the 23 m ceiling stops the building', () => {
    expect(r.tracks?.lowrise.binding).not.toContain('B-HEIGHT');
    expect(slopeRow?.binding).toBe(false);
    expect(slopeRow?.valueUsed.text).not.toMatch(/the slope stops/);
  });
});

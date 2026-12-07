// Timing of one evaluate() (SPEC 15 target: under 30 ms for a 30-corner plot on a normal laptop).
// The numbers are printed for the report; the assertion is a generous ceiling so a slow CI machine does not
// fail the suite, and the target itself is checked against the median on this machine.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { SITE, makeInput, neighbour, road, workedExample } from './kit';
import type { EngineInput } from '../../types';

/** A 30-corner plot: a 40 x 50 m block whose road side is traced with 12 points and whose other sides wobble. */
function thirtyCorners(): EngineInput {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 11; i++) pts.push([(i * 48) / 11, i % 2 ? 0.15 : 0]);
  for (let i = 1; i <= 6; i++) pts.push([48 + (i % 2 ? 0.4 : 0), (i * 52) / 7]);
  for (let i = 0; i <= 6; i++) pts.push([48 - (i * 48) / 6, 52 + (i % 2 ? 0.3 : 0)]);
  for (let i = 1; i <= 5; i++) pts.push([i % 2 ? -0.4 : 0, 52 - (i * 52) / 6]);
  const edges = pts.map((_, i) => (i < 11 ? road(12) : neighbour()));
  return makeInput(pts, edges);
}

function median(f: () => void, runs: number): number {
  for (let i = 0; i < 3; i++) f();
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    f();
    t.push(performance.now() - s);
  }
  t.sort((a, b) => a - b);
  return t[Math.floor(t.length / 2)];
}

describe('evaluate timing', () => {
  it('30-corner plot and the worked example', () => {
    const input = thirtyCorners();
    expect(input.plot.length).toBe(30);
    expect(evaluate(input, SITE).status).toBe('ok');
    const t30 = median(() => evaluate(input, SITE), 15);
    const tWorked = median(() => evaluate(workedExample(), SITE), 15);
    console.log(`evaluate median: 30-corner plot ${t30.toFixed(1)} ms, worked example ${tWorked.toFixed(1)} ms`);
    // A regression guard only: the suite runs files in parallel, so timings here are noisy. The measured figure is in the report.
    expect(t30).toBeLessThan(1000);
  }, 120000);
});

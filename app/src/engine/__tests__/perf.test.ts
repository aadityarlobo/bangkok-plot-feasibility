// Timing of one evaluate() (break-test defect 5). Targets, median of 10 warmed runs:
// an 8-corner plot under 25 ms, the 12-corner dented plot under 60 ms, the 30-corner dented plot under 250 ms.
// Wall-clock targets only mean something when this file runs alone on a quiet machine, so they are
// asserted by `npm run perf`. Inside the full suite (files run in parallel) this test asserts only a
// loose ceiling, ten times the target, to catch a real regression. Measured figures are in the README.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { SITE, workedExample } from './kit';
import { eightCorners, thirtyCorners, twelveCorners } from './plots';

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

const STRICT = process.env.npm_lifecycle_event === 'perf';
const SLACK = STRICT ? 1 : 10;

describe('evaluate timing', () => {
  it(STRICT ? 'meets the targets on the 8, 12 and 30-corner plots' : 'stays within ten times the targets inside the full suite', () => {
    const cases = [
      { name: '8-corner', input: eightCorners(), target: 25 },
      { name: '12-corner dented', input: twelveCorners(), target: 60 },
      { name: '30-corner dented', input: thirtyCorners(), target: 250 },
    ];
    const times = cases.map((c) => {
      expect(evaluate(c.input, SITE).status).toBe('ok');
      return median(() => evaluate(c.input, SITE), 10);
    });
    const lines = cases.map((c, i) => `${c.name} ${times[i].toFixed(1)} ms (target ${c.target})`);
    lines.push(`worked example ${median(() => evaluate(workedExample(), SITE), 10).toFixed(1)} ms`);
    console.log(`evaluate median: ${lines.join('; ')}`);
    cases.forEach((c, i) => expect(times[i], lines[i]).toBeLessThan(c.target * SLACK));
  }, 240000);
});

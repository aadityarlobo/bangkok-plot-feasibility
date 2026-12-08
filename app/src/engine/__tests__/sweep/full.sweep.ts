// The full sweep: SWEEP_N cases (default 1,000) from SWEEP_SEED, every check. Too slow for the default test run;
// run it with `npm run sweep`. It writes a summary (each violation code with its smallest case as a link) to
// SWEEP_OUT, or prints it.

import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeCase } from './cases';
import { sweepCase } from './run';
import type { CaseReport } from './run';

const N = Number(process.env.SWEEP_N ?? 1000);
const SEED = Number(process.env.SWEEP_SEED ?? 1);
const OUT = process.env.SWEEP_OUT ?? null;
/** SWEEP_AIM=sellable runs every case (and every case it is compared with) under "Most sellable area". */
const AIM = process.env.SWEEP_AIM === 'sellable' ? ('sellable' as const) : null;

it(`sweep of ${N} cases`, () => {
  const reports: CaseReport[] = [];
  const t0 = performance.now();
  for (let k = 0; k < N; k++) {
    const c0 = makeCase(SEED * 100000 + k);
    const c = AIM ? { ...c0, settings: { ...c0.settings, aim: AIM }, inputs: { ...c0.inputs, aim: AIM } } : c0;
    reports.push(sweepCase(c, { directions: true, limits: k % 2 === 0, determinism: k % 10 === 0 }));
  }
  const ms = performance.now() - t0;
  const ok = reports.filter((r) => r.status === 'ok');
  const byCode = new Map<string, { count: number; cases: Set<string>; smallest: { area: number; corners: number; v: CaseReport['violations'][number] } }>();
  for (const r of ok) {
    for (const v of r.violations) {
      const e = byCode.get(v.code);
      const size = { area: r.plotArea ?? 0, corners: r.corners, v };
      if (!e) byCode.set(v.code, { count: 1, cases: new Set([r.name]), smallest: size });
      else {
        e.count++;
        e.cases.add(r.name);
        if (size.corners * 1e6 + size.area < e.smallest.corners * 1e6 + e.smallest.area) e.smallest = size;
      }
    }
  }
  const problems = new Map<string, number>();
  for (const r of reports) for (const p of r.problems) problems.set(p, (problems.get(p) ?? 0) + 1);
  const designs = { offered: 0, total: 0 };
  for (const r of ok) for (const d of r.result.designs) {
    designs.total++;
    if (d.available && d.valid) designs.offered++;
  }
  const summary = {
    cases: N,
    seconds: Math.round(ms / 100) / 10,
    ok: ok.length,
    invalid: Object.fromEntries(problems),
    designs,
    violations: [...byCode.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([code, e]) => ({ code, count: e.count, cases: e.cases.size, smallest: { design: e.smallest.v.design, plotArea: e.smallest.area, corners: e.smallest.corners, detail: e.smallest.v.detail, link: e.smallest.v.link } })),
  };
  const text = JSON.stringify(summary, null, 1);
  if (OUT) writeFileSync(OUT, text);
  else console.log(text);
  // Sentences to read as a user would: every 30th valid result.
  if (process.env.SWEEP_SENTENCES) {
    const lines: string[] = [];
    ok.filter((_, i) => i % Math.max(1, Math.floor(ok.length / 30)) === 0).slice(0, 30).forEach((r) => {
      lines.push(`## ${r.name} ${r.link}`);
      for (const d of r.result.designs) {
        lines.push(`${d.id} ${d.name}: ${d.available ? `${d.floorArea} sq m, ${d.floorsCount} floors, ${d.height.roofDeck} m` : 'not available'} ${d.valid ? '' : `(${d.reasons.join(' ')})`}`);
        if (d.limit) lines.push(`  limit: ${d.limit.sentence} | ${d.limit.short}`);
        for (const n of d.notes) lines.push(`  note: ${n}`);
        for (const c of d.checklist) lines.push(`  [${c.pass === null ? 'i' : c.pass ? 'P' : 'F'}] ${c.label} | ${c.required} | ${c.provided}${c.note ? ` | ${c.note}` : ''}`);
      }
      for (const t of [r.result.tracks!.tower, r.result.tracks!.lowrise]) lines.push(`track ${t.id}: ${t.allowed ? 'allowed' : `refused: ${t.reasons.join(' ')}`}; limit: ${t.limit?.sentence ?? '-'}`);
      for (const n of r.result.notes) lines.push(`result note: ${n.message}`);
    });
    writeFileSync(process.env.SWEEP_SENTENCES, lines.join('\n'));
  }
  expect(ok.length).toBeGreaterThan(N / 2);
}, 24 * 3600 * 1000);

// A small pinned part of the sweep (src/engine/__tests__/sweep/full.sweep.ts, `npm run sweep`), in the default run:
// thirty varied cases on the real site data, every check that needs only the result itself, plus the fixes the
// sweep led to, each on the smallest case that showed it.

import { describe, expect, it } from 'vitest';
import { evaluate } from '../../evaluate';
import { makeCase } from './cases';
import { checkResult } from './invariants';
import { caseFromLink, engineInput, linkOf, SITE_DATA } from './site';

describe('sweep, pinned cases', () => {
  it('thirty varied cases pass every check on their own figures', () => {
    const seen: string[] = [];
    let ok = 0;
    for (let k = 0; k < 30; k++) {
      const c = makeCase(7000 + k);
      const input = engineInput(c.inputs);
      const r = evaluate(input, SITE_DATA);
      if (r.status !== 'ok') continue;
      ok++;
      for (const v of checkResult(input, r)) seen.push(`${v.code} ${v.design ?? ''}: ${v.detail} ${linkOf(c.inputs)}`);
    }
    expect(ok).toBeGreaterThan(20);
    expect(seen).toEqual([]);
  }, 60000);

  it('the same input twice gives the same result', () => {
    const input = engineInput(makeCase(7003).inputs);
    expect(JSON.stringify(evaluate(input, SITE_DATA))).toBe(JSON.stringify(evaluate(input, SITE_DATA)));
  });
});

describe('fixes found by the sweep', () => {
  it('two roads, each point on its nearest road: the slope row names the limit that applies to the top floor', () => {
    // Before: "Top 74.1 m with roof; limit at the top floor's nearest point 58.1 m", marked as a pass. The 58.1 m
    // was measured to the far side of the narrow road, which does not govern the part of the top floor the wide road does.
    const r = evaluate(
      engineInput(
        caseFromLink(
          '#v=1&d=2026-12-07&g=bkk2556&p=1005741325,137370839;7818,-3063;1216,2966;-4427,1735;1917,4676;-3391,1329&e=r!@u0=20^-;r!@u1=12.02^-;n!;n!;n!;n!&t=o&f=2.96&r=6&b=15&br=w&s=81&k=1&fl=0&u=200',
        ),
      ),
      SITE_DATA,
    );
    expect(r.tracks?.tower.heightMode).toBe('nearest');
    const row = r.designs.find((d) => d.id === 'A')?.checklist.find((c) => c.label === 'Height slope');
    expect(row?.pass).toBe(true);
    const [top, limit] = (row?.provided.match(/\d+\.\d/g) ?? []).map(Number);
    expect(top).toBeLessThanOrEqual(limit);
    // The open-space note names a share of the plot once, not once per rule that asks for it.
    const open = r.designs.find((d) => d.id === 'A')?.checklist.find((c) => c.label === 'Open space');
    expect(open?.note.match(/10% of the plot area/g)?.length).toBe(1);
  });

  it('the limit names the rule that stops the rear cut, not the first rule to fail at full depth', () => {
    // Before: "Planted ground (977 sq m) trims the ground plate to 604 sq m" with 5,111 sq m planted; counting
    // the fire lane as planted changed nothing. The road-facing line (14.20 m against 14.19 m needed) is what stops it.
    const r = evaluate(
      engineInput(caseFromLink('#v=1&d=2026-12-07&g=bkk2556&p=1005728562,137303300;-2067,-1235;11974,-19163;2067,1235&e=r!@u0=14^-;n!;n!;n!&t=c&f=3.2&r=3&b=5&br=a&s=57&k=1&fl=0&u=80')),
      SITE_DATA,
    );
    const a = r.designs.find((d) => d.id === 'A')!;
    expect(a.limit?.kind).toBe('facade');
    expect(a.limit?.sentence).toMatch(/^The road-facing line rule .* trims the ground plate to 604 sq m/);
    expect(a.notes.join(' ')).toMatch(/for the road-facing line rule/);
  });

  it('a cap reached on exact areas says what the rounded floors add up to', () => {
    // A 17-corner plot: 14 floors of 2,088.36 sq m show as 2,088 each, so the shown total is 31,163 against the 31,168 cap.
    const r = evaluate(
      engineInput(
        caseFromLink(
          '#v=1&d=2026-12-07&g=bkk2556&p=1005712657,137357698;820,-487;1242,-142;1462,414;967,623;825,867;667,1330;89,1314;-359,911;-722,664;-1048,324;-1384,-146;-1233,-580;-799,-657;-863,-1208;-368,-1373;208,-1158&e=n!;n!;n!;n!;n!;r!@u5=26.75^-;n!;n!;n!;n!;n!;n!;n!;n!;n!;n!;n!&t=c&f=3&r=3&b=0&br=n&s=54&k=1&fl=0&u=80',
        ),
      ),
      SITE_DATA,
    );
    const a = r.designs.find((d) => d.id === 'A')!;
    expect(a.floorArea).toBe(31163);
    expect(a.limit?.sentence).toBe('The floor area cap of 31,168 sq m is reached at 15 floors. Each floor is shown to the nearest sq m, so the floors add up to 31,163 sq m.');
  });
});

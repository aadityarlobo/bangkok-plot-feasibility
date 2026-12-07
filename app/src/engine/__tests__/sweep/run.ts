// One sweep case: the result's own checks, then the direction of change against nearby cases, and whether the
// limit sentence names the rule that truly stops the design (relax it a little and the design must grow).

import type { CaseInputs } from '../../../types';
import { evaluate } from '../../evaluate';
import type { Design, EngineResult } from '../../types';
import { scaled, widened, withSet } from './cases';
import type { SweepCase } from './cases';
import { checkResult } from './invariants';
import type { Violation } from './invariants';
import { engineInput, linkOf, SITE_DATA } from './site';

export interface CaseReport {
  name: string;
  link: string;
  plotArea: number | null;
  corners: number;
  status: string;
  problems: string[];
  violations: (Violation & { link: string })[];
  result: EngineResult;
}

export const run = (c: CaseInputs): EngineResult => evaluate(engineInput(c), SITE_DATA);

const byId = (r: EngineResult, id: string): Design | undefined => r.designs.find((d) => d.id === id && d.available && d.valid);

/** Allowed wobble: one sq m per floor, from rounding each plate down to a whole sq m. */
const wobble = (d: Design): number => d.floorsCount + 1;

export interface Options {
  /** Run the direction-of-change comparisons. */
  directions: boolean;
  /** Run the limit relaxations. */
  limits: boolean;
  /** Evaluate twice and compare. */
  determinism: boolean;
}

export function sweepCase(c: SweepCase, opts: Options): CaseReport {
  const input = engineInput(c.inputs);
  const r = evaluate(input, SITE_DATA);
  const link = linkOf(c.inputs);
  const rep: CaseReport = {
    name: c.name,
    link,
    plotArea: r.plot?.area ?? null,
    corners: c.inputs.plot.length,
    status: r.status,
    problems: r.problems.map((p) => p.code),
    violations: [],
    result: r,
  };
  if (r.status !== 'ok') return rep;
  const add = (vs: Violation[], l = link): void => {
    for (const v of vs) rep.violations.push({ ...v, link: l });
  };
  add(checkResult(input, r));

  if (opts.determinism) {
    const again = evaluate(engineInput(c.inputs), SITE_DATA);
    if (JSON.stringify(again) !== JSON.stringify(r)) add([{ code: 'not-deterministic', design: null, detail: 'two runs differ' }]);
  }

  /** Compare a design across two cases: `cmp` returns a violation detail or null. */
  const compare = (other: CaseInputs, code: string, cmp: (a: Design, b: Design) => string | null): EngineResult | null => {
    const r2 = run(other);
    if (r2.status !== 'ok') return null;
    for (const id of ['A', 'B', 'C', 'D']) {
      const a = byId(r, id);
      const b = byId(r2, id);
      if (!a || !b) continue;
      const why = cmp(a, b);
      if (why) rep.violations.push({ code, design: id, detail: why, link: `${link}  vs  ${linkOf(other)}` });
    }
    return r2;
  };

  if (opts.directions) {
    const hasRoad = c.edges.some((e) => e.kind === 'road');
    // A wider road never gives less floor area.
    if (hasRoad) compare(widened(c, 2), 'wider-road-less-area', (a, b) => (b.floorArea < a.floorArea - wobble(a) ? `${a.floorArea} -> ${b.floorArea} with roads 2 m wider` : null));
    // A taller floor-to-floor height never gives more floors.
    if (c.settings.floorHeight <= 4.2) compare(withSet(c, { floorHeight: Math.round((c.settings.floorHeight + 0.3) * 100) / 100 }), 'taller-floor-more-floors', (a, b) => (b.floorsCount > a.floorsCount ? `${a.floorsCount} -> ${b.floorsCount} floors with floors 0.3 m taller` : null));
    // A bonus raises the cap by exactly its percentage.
    if (c.settings.bonusPct < 20) {
      const pct = (c.settings.bonusPct + 5) as 5 | 10 | 15 | 20;
      const r2 = run(withSet(c, { bonusPct: pct, bonusRoute: 'green' }));
      if (r2.status === 'ok' && r2.tracks && r.tracks) {
        const plain = Math.floor(8 * r.plot!.area + 1e-9);
        const expect = Math.floor(8 * (1 + pct / 100) * r.plot!.area + 1e-9);
        const capped = r2.tracks.tower.cap === 30000 || r2.tracks.tower.cap === 10000;
        if (!capped && r2.tracks.tower.cap !== Math.min(expect, Math.floor(10 * r.plot!.area + 1e-9))) add([{ code: 'bonus-cap', design: null, detail: `cap ${r2.tracks.tower.cap} vs ${expect} (plain ${plain}) at ${pct}%` }], linkOf(withSet(c, { bonusPct: pct, bonusRoute: 'green' })));
      }
    }
    // Condominium and office: open space and parking follow the table (checked by checkResult on each); the
    // office never needs more open space than the condominium for the same plates.
    const other = c.settings.buildingType === 'condo' ? 'office' : 'condo';
    compare(withSet(c, { buildingType: other }), 'type-switch', (a, b) => {
      const condo = other === 'office' ? a : b;
      const office = other === 'office' ? b : a;
      if (office.floorArea === condo.floorArea && office.openRequired > condo.openRequired) return `office needs ${office.openRequired} open, condominium ${condo.openRequired}`;
      return null;
    });
    // Scaling a plot up about its centre never gives less floor area.
    compare(scaled(c, 1.1), 'scaled-up-less-area', (a, b) => (b.floorArea < a.floorArea - wobble(a) ? `${a.floorArea} -> ${b.floorArea} with the plot 10% larger each way` : null));
  }

  if (opts.limits) {
    for (const d of r.designs) {
      if (!d.available || !d.valid || !d.limit || d.id === 'D') continue;
      const k = d.limit.kind;
      const grows = (other: CaseInputs, what: string, code: string): void => {
        const r2 = run(other);
        const b = r2.status === 'ok' ? byId(r2, d.id) : undefined;
        if (b && b.floorArea <= d.floorArea) rep.violations.push({ code, design: d.id, detail: `limit "${d.limit!.short}": ${what} gives ${d.floorArea} -> ${b.floorArea}`, link: `${link}  vs  ${linkOf(other)}` });
      };
      const flat = (other: CaseInputs, what: string, code: string): void => {
        const r2 = run(other);
        const b = r2.status === 'ok' ? byId(r2, d.id) : undefined;
        if (b && b.floorArea > d.floorArea + wobble(d)) rep.violations.push({ code, design: d.id, detail: `limit "${d.limit!.short}": ${what} gives ${d.floorArea} -> ${b.floorArea}`, link: `${link}  vs  ${linkOf(other)}` });
      };
      const bonusUp = c.settings.bonusPct < 20 ? withSet(c, { bonusPct: (c.settings.bonusPct + 5) as 5 | 10 | 15 | 20, bonusRoute: 'green' }) : null;
      if (k === 'cap') {
        if (bonusUp && d.track === 'tower') grows(bonusUp, 'a 5% larger bonus', 'limit-cap-bonus-no-growth');
        flat(widened(c, 4), 'roads 4 m wider', 'limit-cap-road-grows');
      }
      if (k === 'slope') {
        grows(widened(c, 4), 'roads 4 m wider', 'limit-slope-road-no-growth');
        if (bonusUp) flat(bonusUp, 'a 5% larger bonus', 'limit-slope-bonus-grows');
      }
      if (k === 'planted' && d.track === 'tower' && !c.settings.fireLanePlanted) grows(withSet(c, { fireLanePlanted: true }), 'counting the fire lane as planted', 'limit-planted-no-growth');
      if ((k === 'planted' || k === 'openSpace') && bonusUp && !/stops the building/.test(d.limit.sentence)) flat(bonusUp, 'a 5% larger bonus', 'limit-open-bonus-grows');
      if (k === 'lowriseCeiling' && d.limit.ruleId === 'B-HR') {
        // Floors low enough for one more storey under 23 m.
        const fh = Math.floor((22.9 / (d.floorsCount + 1)) * 100) / 100;
        if (fh >= 2.8) grows(withSet(c, { floorHeight: fh }), `floors of ${fh} m`, 'limit-ceiling-no-growth');
      }
      if (k === 'area30k') grows(widened(c, Math.max(0, 18 - Math.min(...c.edges.filter((e) => e.kind === 'road').map((e) => (e as { width: number }).width)))), 'roads at least 18 m wide', 'limit-30k-no-growth');
    }
  }
  return rep;
}

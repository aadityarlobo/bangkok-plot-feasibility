// The summary a client is handed: page 1 has the answer (headline figures, what limits it, a plan and a
// section drawn from the result, the checklist); page 2 has the working (plot, inputs, floor table, rules
// with sources, credits). Shown in a dialog; printed from a plain copy outside the dialog (summary.css).

import { MODEL } from '../rules';
import { flushSync } from 'react-dom';
import { useEffect, useState, type ReactNode } from 'react';
import type { CheckRow, Design, EngineResult } from '../engine';
import type { SiteBundle } from '../data/load';
import { formatRaiNganWah } from '../data/units';
import { fmt1, fmt2, fmtInt } from '../engine/round';
import { shownDesign, useResultsStore } from '../state/results';
import { PrintIcon } from './icons';
import { Modal } from './Modal';
import { PlanDrawing } from './PlanDrawing';
import { SectionDrawing } from './SectionDrawing';
import { FEASIBILITY_SENTENCE } from './share';
import { DATA_CREDIT, dateText, LICENCE_NOTE, MAP_CREDIT } from './sourcesText';
import { useSiteNotes } from './useSiteNotes';
import { isAssumed, limitsDesign, noteTexts, shortTop } from './view/model';
import { parkingNote } from './parkingNote';

const ROUTE: Record<string, string> = { none: 'none', affordable: 'affordable housing', water: 'water retention', green: 'green building rating' };
const KIND: Record<string, string> = { road: 'Road', neighbour: 'Neighbour', waterway: 'Waterway' };
const TRACK: Record<string, string> = { tower: 'Tower', lowrise: 'Low-rise' };
const CHECKED: Record<string, string> = {
  'legal text': 'Legal text',
  'legal text, two sources': 'Legal text ×2',
  'secondary copy': 'Secondary copy',
  'not verified': 'Not verified',
};
const yes = (b: boolean) => (b ? 'Yes' : 'No');

/** A number with its unit that never wraps apart. */
const N = ({ children }: { children: ReactNode }) => <span className="nw">{children}</span>;
const sqm = (n: number) => <N>{fmtInt(n)} sq m</N>;
const m1 = (n: number) => <N>{fmt1(n)} m</N>;

/** A long floor list in two side-by-side halves, so it fits beside the rest of page 2. */
/** The floor table in up to three side-by-side parts, so a tall building fits the page. */
function halves<T>(rows: readonly T[]): T[][] {
  if (rows.length <= 8) return [[...rows]];
  const parts = rows.length <= 16 ? 2 : 3;
  const size = Math.ceil(rows.length / parts);
  return Array.from({ length: parts }, (_, i) => rows.slice(i * size, (i + 1) * size)).filter((p) => p.length);
}

/** Pass/fail rows, plus informative rows the rules list does not already carry. */
function summaryChecks(design: Design, result: EngineResult): CheckRow[] {
  const ruled = new Set(result.rules.map((r) => r.ruleId));
  return design.checklist.filter((c) => c.pass !== null || !ruled.has(c.ruleId) || isAssumed(c));
}

function Figures({ design }: { design: Design }) {
  const judged = design.checklist.filter((c) => c.pass !== null);
  const pass = judged.filter((c) => c.pass).length;
  const word = design.saleableWord.charAt(0).toUpperCase() + design.saleableWord.slice(1);
  const withRoof = design.heights?.withRoof?.value ?? design.height.withRoof;
  const figs: { label: string; value: ReactNode; sub?: ReactNode }[] = [
    { label: 'Floor area', value: sqm(design.floorArea) },
    { label: 'Floors', value: fmtInt(design.floorsCount) },
    { label: 'Height', value: m1(design.heights?.roofDeck?.value ?? design.height.roofDeck), sub: <>{m1(withRoof)} with roof</> },
    { label: 'Floor area ratio', value: fmt2(design.far) },
    { label: word, value: sqm(design.saleableArea) },
    { label: 'Checks', value: <N>{pass}/{judged.length}</N>, sub: pass === judged.length ? 'all pass' : `${judged.length - pass} fail` },
  ];
  return (
    <dl className="summary-figures num">
      {figs.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
          {f.sub ? <dd className="summary-sub">{f.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

function SummaryBody({ bundle }: { bundle: SiteBundle | null }) {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const stale = useResultsStore((s) => s.stale);
  const notes = useSiteNotes(bundle);
  const [today] = useState(() => dateText(new Date().toISOString()));
  if (!result || !result.plot) return <p>Draw a plot first.</p>;
  const design = shownDesign({ result, selected, pushed });
  const usable = design && design.available ? design : null;
  const input = result.input;
  const p = result.plot;
  const rules = usable ? result.rules.filter((r) => r.track === null || r.track === usable.track) : result.rules;
  const docs = [...new Map(rules.map((r) => [r.document, { document: r.document, url: r.url }])).values()];
  const docNumber = new Map(docs.map((d, i) => [d.document, String(i + 1)]));
  // Rules that set a number go in the table; rules shown for information only go in one sentence under it.
  const limiting = rules.filter((r) => !r.informative);
  const informative = rules.filter((r) => r.informative);
  const sentence = usable ? (usable.limit?.sentence ?? usable.notes[0] ?? '') : (result.designs.find((d) => d.reasons.length)?.reasons[0] ?? '');
  const checks = usable ? summaryChecks(usable, result) : [];
  const allNotes = [...new Set([...notes.map((n) => n.message), ...noteTexts(result)])];
  const office = input.buildingType === 'office';

  return (
    <article className="summary-doc">
      <header className="summary-head">
        <h1>Plot feasibility summary</h1>
        <p>
          Zone <span lang="th">ย.10-4</span>, Sukhumvit, Bangkok. Prepared {today}.
        </p>
        <p className="summary-muted">{FEASIBILITY_SENTENCE} To reopen this case, use Copy link in the tool; IFC, DXF and OBJ files of the design are under Share.</p>
        {stale ? <p className="summary-warning">The inputs changed after these figures were worked out; they are for the last valid plot.</p> : null}
      </header>

      {usable ? (
        <section className="summary-block">
          <h2>
            Design {usable.id}. {usable.name}
            {usable.pushed ? ', pushed' : ''} <span className="summary-muted">({TRACK[usable.track]}, {usable.classLabel})</span>
          </h2>
          <Figures design={usable} />
          {sentence ? <p className="summary-limit">{sentence}</p> : null}
          {usable.usable?.sentence ? <p className="summary-muted">{usable.usable.sentence}</p> : null}
        </section>
      ) : (
        <section className="summary-block">
          <h2>No design fits this plot</h2>
          {sentence ? <p className="summary-limit">{sentence}</p> : null}
        </section>
      )}

      <div className="summary-drawings">
        <figure>
          <PlanDrawing result={result} design={usable} />
          <figcaption>Plan. The main road runs along the bottom.</figcaption>
        </figure>
        {usable ? (
          <figure>
            <SectionDrawing result={result} design={usable} />
            <figcaption>Section across the main road, with the 2 to 1 height slope.</figcaption>
          </figure>
        ) : null}
      </div>

      {usable ? (
        <section className="summary-block">
          <h2>Checklist</h2>
          <table className="summary-table">
            <thead>
              <tr>
                <th>Check</th>
                <th>Required</th>
                <th>Design</th>
                <th className="is-result">Result</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c, i) => (
                <tr key={`${c.ruleId}${i}`} className={c.pass === false ? 'is-fail' : isAssumed(c) ? 'is-assumed' : undefined}>
                  <td>{c.label}</td>
                  <td>{c.required}</td>
                  <td>
                    {shortTop(c.provided)}
                    {c.note && c.pass !== true ? <span className="summary-muted"> {c.note}</span> : null}
                  </td>
                  <td className="is-result">{isAssumed(c) ? 'Assumed' : c.pass === null ? 'Note' : c.pass ? 'Pass' : 'Fail'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}


        <section className="summary-block summary-credits">
          <h2>Sources</h2>
          {informative.length ? (
            <p className="summary-muted">
              Also read, for information: {informative.map((r) => `${r.label.charAt(0).toLowerCase()}${r.label.slice(1)}`).join('; ')}.
            </p>
          ) : null}
          <p className="summary-docs">
            Rule sources: {docs.map((d, i) => `${i + 1}. ${d.document}`).join('; ')}.
          </p>
</section>

      <div className="summary-page2">
        <section className="summary-block">
          <h2>Plot</h2>
          <p>
            Area <N>{fmt1(p.area)} sq m</N> <span className="summary-muted">({formatRaiNganWah(p.area)})</span>, perimeter <N>{fmt2(p.perimeter)} m</N>, {p.edges.length} corners.
          </p>
          <table className="summary-table num">
            <thead>
              <tr>
                <th>Edge</th>
                <th>Faces</th>
                <th>Length, m</th>
                <th>Road</th>
                <th>Width, m</th>
                <th>Planned, m</th>
              </tr>
            </thead>
            <tbody>
              {p.edges.map((e) => (
                <tr key={e.index}>
                  <td>{e.index + 1}</td>
                  <td>{KIND[e.kind] ?? e.kind}</td>
                  <td>{fmt2(e.length)}</td>
                  <td>{e.roadName ?? ''}</td>
                  <td>{e.width === null ? '' : fmt1(e.width)}</td>
                  <td>{e.plannedWidth === null ? '' : fmt1(e.plannedWidth)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="summary-block">
          <h2>Inputs and assumptions</h2>
          <dl className="summary-facts num">
            <div><dt>Building type</dt><dd>{office ? 'Office' : 'Condominium'}</dd></div>
            <div><dt>Aim for</dt><dd>{input.aim === 'sellable' ? `Most ${office ? 'lettable' : 'sellable'} area` : 'Most floor area'}</dd></div>
            <div><dt>Floor to floor</dt><dd>{m1(input.floorHeight)}, assumed</dd></div>
            <div><dt>Roof allowance</dt><dd>{m1(input.roofAllowance)}, assumed</dd></div>
            <div><dt>Floor area bonus</dt><dd>{input.bonusPct}%{input.bonusPct ? `, ${ROUTE[input.bonusRoute]}` : ''}</dd></div>
            <div><dt>{office ? 'Lettable' : 'Sellable'} share</dt><dd>{Math.round(input.sellableShare * 100)}%, assumed</dd></div>
            <div><dt>Useful floor depth</dt><dd>{m1(input.usefulDepth ?? MODEL.usefulDepth[input.buildingType])} from an outside wall, assumed</dd></div>
            {office ? null : <div><dt>Average unit</dt><dd>{sqm(input.avgUnit)}, assumed</dd></div>}
            <div><dt>Parking in floor area</dt><dd>{yes(input.countParking)}, our reading</dd></div>
            <div><dt>Fire lane counts as planted</dt><dd>{yes(input.fireLanePlanted)}, judgment call</dd></div>
          </dl>
          {result.bonus ? <p className="summary-muted">{result.bonus.condition}</p> : null}
          {allNotes.map((m) => (
            <p key={m} className="summary-muted">{m}</p>
          ))}
        </section>

        {usable ? (
          <section className="summary-block">
            <h2>Design {usable.id} in detail</h2>
            <p>
              Ground floor <N>{sqm(usable.groundCoverage)}</N>; parking at least {fmtInt(usable.parkingSpaces)} spaces
              {usable.units !== null ? `; ${fmtInt(usable.units)} units` : ''}. Open space and planting are in the checklist on page 1.
            </p>
            <h3>Floor by floor <span className="summary-muted">(areas in sq m)</span></h3>
            <div className="summary-floor-grid">
              {halves(usable.floors).map((part, i) => (
                <table key={i} className="summary-table num summary-floors">
                  <thead>
                    <tr><th>Level</th><th>Top, m</th><th>Plate</th><th>Total</th></tr>
                  </thead>
                  <tbody>
                    {part.map((f) => (
                      <tr key={f.level}><td>{f.level}</td><td>{fmt1(f.top)}</td><td>{fmtInt(f.area)}</td><td>{fmtInt(f.runningTotal)}</td></tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
            <p className="summary-total num">
              Total floor area <N>{fmtInt(usable.floorArea)} sq m</N>
            </p>
            {parkingNote(usable, input.countParking) ? <p className="summary-muted">{parkingNote(usable, input.countParking)}</p> : null}
          </section>
        ) : null}

        <section className="summary-block summary-rules">
          <h2>Rules{usable ? ` for the ${TRACK[usable.track].toLowerCase()} track` : ''}, with sources</h2>
          <table className="summary-table">
            <thead>
              <tr><th>Rule</th><th>Required</th><th>Source</th><th>Checked</th></tr>
            </thead>
            <tbody>
              {limiting.map((r, i) => (
                <tr key={i}>
                  <td>
                    {r.label}
                    {limitsDesign(r, usable) ? <strong> Limits this plot.</strong> : null}
                  </td>
                  <td>{r.required.text}</td>
                  <td>{docNumber.get(r.document) ?? ''}. {r.clause}</td>
                  <td>{CHECKED[r.verification] ?? r.verification}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

          <p className="summary-credit-line">
            Site data: {DATA_CREDIT}{bundle?.meta.fetchedAt ? `, fetched ${dateText(bundle.meta.fetchedAt)}` : ''}. {MAP_CREDIT} {LICENCE_NOTE}
          </p>
      </div>
    </article>
  );
}

/** The summary dialog, plus the plain copy that is printed (the dialog itself never prints). */
export function Summary({ bundle }: { bundle: SiteBundle | null }) {
  const dialog = useResultsStore((s) => s.dialog);
  const openDialog = useResultsStore((s) => s.openDialog);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const open = dialog === 'summary';
  return (
    <>
      <Modal
        open={open}
        title="Summary"
        onClose={() => openDialog(null)}
        className="summary-modal"
        actions={
          <button type="button" className="button is-primary is-small" onClick={() => window.print()}>
            <PrintIcon />
            Print
          </button>
        }
      >
        <SummaryBody bundle={bundle} />
      </Modal>
      {printing || open ? (
        <div className="print-only" aria-hidden="true">
          <SummaryBody bundle={bundle} />
        </div>
      ) : null}
    </>
  );
}

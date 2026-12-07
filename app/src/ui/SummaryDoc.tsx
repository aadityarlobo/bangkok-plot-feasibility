// The one-page summary: plot facts, inputs and assumptions, the rules with their sources, the selected
// design's numbers, checklist and floor table, the credits and the licence note. Shown in a dialog and
// printed with the print stylesheet (panels.css @media print).

import { flushSync } from 'react-dom';
import { useEffect, useState } from 'react';
import type { SiteBundle } from '../data/load';
import { fmt1, fmt2, fmtInt } from '../engine/round';
import { shownDesign, useResultsStore } from '../state/results';
import { PrintIcon } from './icons';
import { Modal } from './Modal';
import { caseLink, FEASIBILITY_SENTENCE } from './share';
import { DATA_CREDIT, dateText, LICENCE_NOTE, MAP_CREDIT } from './sourcesText';
import { useSiteNotes } from './useSiteNotes';
import { area, headlineView, metres1, passCount, TRACK_LABEL, VERIFICATION_TEXT } from './view/model';

const ROUTE: Record<string, string> = { none: 'none', affordable: 'affordable housing', water: 'water retention', green: 'green building rating' };
const yes = (b: boolean) => (b ? 'Yes' : 'No');

function SummaryBody({ bundle }: { bundle: SiteBundle | null }) {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const stale = useResultsStore((s) => s.stale);
  const notes = useSiteNotes(bundle);
  const [today] = useState(() => dateText(new Date().toISOString()));
  if (!result || !result.plot) return <p>Draw a plot first.</p>;
  const design = shownDesign({ result, selected, pushed });
  const track = design && result.tracks ? result.tracks[design.track] : null;
  const head = design ? headlineView(design, track) : null;
  const input = result.input;
  const p = result.plot;
  const link = caseLink(bundle?.meta ?? null);
  // Each document once, numbered; the rules table cites the number and the clause.
  const docs = [...new Map(result.rules.map((r) => [r.document, { document: r.document, url: r.url }])).values()];
  const docNumber = new Map(docs.map((d, i) => [d.document, String(i + 1)]));
  return (
    <article className="summary-doc">
      <header className="summary-head">
        <h1>Plot feasibility summary</h1>
        <p>
          Zone <span lang="th">ย.10-4</span>, Sukhumvit, Bangkok. Prepared {today}.
        </p>
        <p className="summary-warning">{FEASIBILITY_SENTENCE} The rules, sources and assumptions are listed below.</p>
        {stale ? <p className="summary-warning">The inputs have changed since these figures were computed; they are from the last valid outline.</p> : null}
        {link ? <p className="summary-link">Reopen this case: {link}</p> : null}
      </header>

      <div className="summary-cols">
      <section>
        <h2>Plot</h2>
        <dl className="summary-facts num">
          <div><dt>Area</dt><dd>{area(p.area)} ({p.rai} rai {p.ngan} ngan {fmt1(p.wah)} sq wah)</dd></div>
          <div><dt>Perimeter</dt><dd>{fmt2(p.perimeter)} m</dd></div>
          <div><dt>Corners</dt><dd>{p.edges.length}</dd></div>
        </dl>
        <table className="summary-table num">
          <thead><tr><th>Edge</th><th>Faces</th><th>Length, m</th><th>Road</th><th>Width, m</th><th>Planned, m</th></tr></thead>
          <tbody>
            {p.edges.map((e) => (
              <tr key={e.index}>
                <td>{e.index + 1}</td>
                <td>{e.kind}</td>
                <td>{fmt2(e.length)}</td>
                <td lang={e.roadName ? 'th' : undefined}>{e.roadName ?? ''}</td>
                <td>{e.width === null ? '' : fmt1(e.width)}</td>
                <td>{e.plannedWidth === null ? '' : fmt1(e.plannedWidth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Inputs and assumptions</h2>
        <dl className="summary-facts num">
          <div><dt>Building type</dt><dd>{input.buildingType === 'office' ? 'Office' : 'Condominium'}</dd></div>
          <div><dt>Floor-to-floor height</dt><dd>{fmt1(input.floorHeight)} m (assumption)</dd></div>
          <div><dt>Roof allowance</dt><dd>{fmt1(input.roofAllowance)} m (assumption)</dd></div>
          <div><dt>Floor area bonus</dt><dd>{input.bonusPct}%{input.bonusPct ? `, by ${ROUTE[input.bonusRoute]}` : ''}</dd></div>
          <div><dt>{input.buildingType === 'office' ? 'Lettable' : 'Sellable'} share</dt><dd>{Math.round(input.sellableShare * 100)}% (assumption)</dd></div>
          {input.buildingType === 'condo' ? <div><dt>Average unit</dt><dd>{fmtInt(input.avgUnit)} sq m (assumption)</dd></div> : null}
          <div><dt>Parking counted in floor area</dt><dd>{yes(input.countParking)} (our reading, no ruling found)</dd></div>
          <div><dt>Fire lane counts as planted</dt><dd>{yes(input.fireLanePlanted)} (judgment call)</dd></div>
        </dl>
        {[...notes.map((n) => n.message), ...result.notes.map((n) => n.message)].map((m) => (
          <p key={m} className="summary-note">{m}</p>
        ))}
      </section>

      {design && head ? (
        <section>
          <h2>Design {head.title}</h2>
          <dl className="summary-facts num">
            {head.figures.map((f) => (
              <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
            ))}
            <div><dt>Height with roof</dt><dd>{metres1(design.height.withRoof)}</dd></div>
            <div><dt>Class</dt><dd>{design.classLabel}</dd></div>
            <div><dt>Ground coverage</dt><dd>{area(design.groundCoverage)}</dd></div>
            <div><dt>Open space</dt><dd>{area(design.openProvided)}, {fmtInt(design.openRequired)} required</dd></div>
            <div><dt>Planted</dt><dd>{area(design.plantedProvided)}, {fmtInt(design.plantedRequired)} required</dd></div>
            <div><dt>Parking (minimum)</dt><dd>{fmtInt(design.parkingSpaces)} spaces</dd></div>
            {design.units !== null ? <div><dt>Units</dt><dd>{fmtInt(design.units)}</dd></div> : null}
          </dl>
          <p className="summary-note">{head.sentence}</p>
          <h3>Checklist: {passCount(design.checklist).text}</h3>
          <table className="summary-table">
            <thead><tr><th>Check</th><th>Required</th><th>Provided</th><th className="is-result">Result</th></tr></thead>
            <tbody>
              {design.checklist.map((c, i) => (
                <tr key={`${c.ruleId}${i}`}>
                  <td>{c.label}</td>
                  <td>{c.required}</td>
                  <td>{c.provided}{c.note ? `. ${c.note}` : ''}</td>
                  <td className="is-result">{c.pass === null ? 'Note' : c.pass ? 'Pass' : 'Fail'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Floor by floor</h3>
          <table className="summary-table num">
            <thead><tr><th>Level</th><th>Top, m</th><th>Plate, sq m</th><th>Running total, sq m</th></tr></thead>
            <tbody>
              {design.floors.map((f) => (
                <tr key={f.level}><td>{f.level}</td><td>{fmt1(f.top)}</td><td>{fmtInt(f.area)}</td><td>{fmtInt(f.runningTotal)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><th colSpan={3}>Total floor area</th><td>{fmtInt(design.floorArea)}</td></tr></tfoot>
          </table>
        </section>
      ) : (
        <section>
          <h2>Designs</h2>
          <p>No design fits this plot.</p>
        </section>
      )}

      {result.tracks ? (
        <section>
          <h2>Tracks</h2>
          {[result.tracks.tower, result.tracks.lowrise].map((t) => (
            <p key={t.id}>
              {TRACK_LABEL[t.id]}: {t.allowed ? `allowed; floor area cap ${area(t.cap)}.` : t.reasons.join(' ')}
            </p>
          ))}
        </section>
      ) : null}
      </div>

      <section>
        <h2>Rules that apply, with sources</h2>
        <table className="summary-table">
          <thead><tr><th>Rule</th><th>Required</th><th>Here</th><th>Source (document, clause)</th><th>Verification</th></tr></thead>
          <tbody>
            {result.rules.map((r, i) => (
              <tr key={i}>
                <td>{r.label}{r.track ? ` (${TRACK_LABEL[r.track].toLowerCase()})` : ''}{r.binding ? '. Limits this plot.' : ''}</td>
                <td>{r.required.text}</td>
                <td>{r.valueUsed.text}</td>
                <td>{docNumber.get(r.document) ?? ''}. {r.clause}</td>
                <td title={VERIFICATION_TEXT[r.verification]}>{r.verification}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ol className="summary-docs">
          {docs.map((d) => (
            <li key={d.document}>
              {d.document}. <span className="summary-url">{d.url}</span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Credits and data licence</h2>
        <p>Site data: {DATA_CREDIT}, fetched {dateText(bundle?.meta.fetchedAt ?? null)}.</p>
        <p>{LICENCE_NOTE}</p>
        <p>{MAP_CREDIT}</p>
        <p className="summary-warning">{FEASIBILITY_SENTENCE}</p>
      </section>
    </article>
  );
}

/** The summary dialog, plus a print-only copy rendered while the browser prints from anywhere. */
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
      {printing && !open ? (
        <div className="print-only">
          <SummaryBody bundle={bundle} />
        </div>
      ) : null}
    </>
  );
}

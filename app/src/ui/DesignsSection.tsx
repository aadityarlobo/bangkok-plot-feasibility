// The designs the engine offers as cards, the selected one's checklist and floor-by-floor table, and
// (further down the panel) compare and push.

import { useId } from 'react';
import type { Design, DesignId, EngineResult } from '../engine';
import { MODEL } from '../rules';
import { shownDesign, useResultsStore } from '../state/results';
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon, MinusIcon, PlusIcon } from './icons';
import {
  cardGroups,
  checklistView,
  compareRows,
  compareSentence,
  designLine,
  designNotes,
  floorsText,
  floorTable,
  metres1,
  area,
  passCount,
  trackRefusal,
  usableSentence,
  type CheckView,
} from './view/model';

const SCALE_MIN = Math.round(MODEL.plateScaleMin * 100);
const SCALE_MAX = Math.round(MODEL.plateScaleMax * 100);

function DesignCard({ d, selected, onSelect }: { d: Design; selected: boolean; onSelect(): void }) {
  const checks = passCount(d.checklist);
  if (!d.available) {
    return (
      <div className="design-card is-unavailable" aria-disabled="true">
        <span className="card-title">
          <span className="card-id">{d.id}</span>
          {d.name}
        </span>
        <span className="card-line">{designLine(d)}</span>
      </div>
    );
  }
  return (
    <button type="button" className={`design-card${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={onSelect}>
      <span className="card-title">
        <span className="card-id">{d.id}</span>
        {d.name}
      </span>
      <span className="card-area num">{area(d.floorArea)}</span>
      <span className="card-figs num">
        {floorsText(d.floorsCount)}, {metres1(d.height.roofDeck)}
      </span>
      <span className={`card-checks${checks.allPass ? '' : ' is-fail'}`}>
        {checks.allPass ? <CheckIcon /> : <CrossIcon />}
        {checks.text}
      </span>
      <span className="card-line">{designLine(d)}</span>
    </button>
  );
}

export function DesignsSection() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const s = useResultsStore.getState;
  if (!result) return null;
  const shown = shownDesign({ result, selected, pushed });
  const refusal = trackRefusal(result);
  const groups = cardGroups(result);
  const offered = result.designs.filter((d) => d.available).length;
  const usable = shown ? usableSentence(shown) : null;
  const notes = shown ? designNotes(shown) : [];
  return (
    <section className="section" aria-labelledby="designs-heading">
      <div className="section-head">
        <h2 id="designs-heading" className="section-title">Designs that fit</h2>
        <span className="section-aside">{offered === 0 ? 'None' : `${offered} of ${result.designs.length}`}</span>
      </div>
      {refusal ? <p className="refusal">{refusal}</p> : null}
      <div className="design-grid">
        {groups.map((g) => {
          if (g.kind === 'refused') {
            return (
              <p key={g.ids.join()} className="design-refused">
                {g.label}
              </p>
            );
          }
          const d = result.designs.find((x) => x.id === g.ids[0]);
          return d ? <DesignCard key={d.id} d={d} selected={d.id === selected} onSelect={() => s().selectDesign(d.id as DesignId)} /> : null;
        })}
      </div>
      {offered === 0 ? <p className="field-hint">No design fits this plot.</p> : null}
      {usable || notes.length ? (
        <div className="design-notes">
          {usable ? <p className="num">{usable}</p> : null}
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function StatusPill({ pass, assumed = false }: { pass: boolean | null; assumed?: boolean }) {
  if (assumed)
    return (
      <span className="pill is-assumed">
        Assumed
      </span>
    );
  if (pass === null)
    return (
      <span className="pill is-note">
        <InfoIcon />
        Note
      </span>
    );
  return pass ? (
    <span className="pill is-pass">
      <CheckIcon />
      Pass
    </span>
  ) : (
    <span className="pill is-fail">
      <CrossIcon />
      Fail
    </span>
  );
}

export function Checklist({ rows }: { rows: readonly CheckView[] }) {
  return (
    <ul className="checklist">
      {rows.map((c) => (
        <li key={c.key} className={`check-row${c.assumed ? ' is-assumed' : c.pass === null ? ' is-note' : c.pass ? '' : ' is-fail'}`}>
          <StatusPill pass={c.pass} assumed={c.assumed} />
          <div className="check-body">
            <p className="check-label">{c.label}</p>
            <p className="check-figs">
              <span className="check-key">Required</span> {c.required}
              <span className="check-sep" aria-hidden="true"> · </span>
              <span className="check-key">Design</span> {c.design}
            </p>
            {c.note && c.pass !== true ? <p className={`check-note${c.pass === false ? ' is-fail' : ''}`}>{c.note}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Failing rows and notes always show; the passing rows fold into one line until opened. */
function SplitChecklist({ rows }: { rows: CheckView[] }) {
  const passing = rows.filter((r) => r.pass === true);
  const rest = rows.filter((r) => r.pass !== true);
  return (
    <>
      {rest.length ? <Checklist rows={rest} /> : null}
      {passing.length ? (
        <details className="disclosure sub">
          <summary className="disclosure-summary">
            <span className="sub-title">{passing.length === 1 ? 'The passing check' : `The ${passing.length} passing checks`}</span>
          </summary>
          <div className="disclosure-body">
            <Checklist rows={passing} />
          </div>
        </details>
      ) : null}
    </>
  );
}

/** The selected design's checklist: pass/fail rows, then notes that are not rules in the list below. */
export function ChecklistSection() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const shown = result ? shownDesign({ result, selected, pushed }) : null;
  if (!result || !shown) return null;
  const count = passCount(shown.checklist);
  return (
    <section className="section" aria-labelledby="checks-heading">
      <div className="section-head">
        <h2 id="checks-heading" className="section-title">
          Checklist, design {shown.id}
          {shown.pushed ? ' pushed' : ''}
        </h2>
        <span className={`section-aside${count.allPass ? '' : ' is-fail'}`}>{count.text}</span>
      </div>
      <SplitChecklist rows={checklistView(shown.checklist, result.rules)} />
    </section>
  );
}

export function FloorTable({ design, caption }: { design: Design; caption?: string }) {
  const t = floorTable(design);
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={caption ?? `Floors of design ${design.id}`}>
      <table className="floor-table num">
        <thead>
          <tr>
            <th scope="col">Level</th>
            <th scope="col">Top, m</th>
            <th scope="col">Plate, sq m</th>
            <th scope="col">Running total, sq m</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.level}>
              <td>{r.level}</td>
              <td>{r.top}</td>
              <td>{r.area}</td>
              <td>{r.running}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>Total floor area</th>
            <td>{t.total}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function FloorsSection() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const shown = result ? shownDesign({ result, selected, pushed }) : null;
  if (!shown || !shown.available) return null;
  return (
    <section className="section" aria-labelledby="floors-heading">
      <div className="section-head">
        <h2 id="floors-heading" className="section-title">Floor by floor</h2>
        <span className="section-aside num">{floorsText(shown.floorsCount)}</span>
      </div>
      <FloorTable design={shown} />
    </section>
  );
}

function PushControls({ base }: { base: Design }) {
  const push = useResultsStore((s) => s.push);
  const pushed = useResultsStore((s) => s.pushed);
  const failed = useResultsStore((s) => s.pushFailed);
  const note = useResultsStore((s) => s.pushNote);
  const stale = useResultsStore((s) => s.stale);
  const s = useResultsStore.getState;
  const id = useId();
  const floorsDelta = push?.floorsDelta ?? 0;
  const scale = Math.round((push?.plateScale ?? 1) * 100);
  const set = (floors: number, pct: number) => {
    if (floors === 0 && pct === 100) s().resetPush();
    else s().setPush({ floorsDelta: floors, plateScale: pct / 100 });
  };
  const floors = base.floorsCount + floorsDelta;
  return (
    <div className="push">
      <div className="push-row">
        <span className="field-label" id={`${id}-floors`}>Floors</span>
        <div className="mini-stepper" role="group" aria-labelledby={`${id}-floors`}>
          <button type="button" className="stepper-button" onClick={() => set(floorsDelta - 1, scale)} disabled={floors <= 1 || stale} aria-label="One floor fewer">
            <MinusIcon />
          </button>
          <output className="num" aria-live="polite">
            {floors}
            <span className="unit">{floorsDelta === 0 ? ' offered' : ` (${floorsDelta > 0 ? '+' : ''}${floorsDelta})`}</span>
          </output>
          <button type="button" className="stepper-button" onClick={() => set(floorsDelta + 1, scale)} disabled={stale} aria-label="One floor more">
            <PlusIcon />
          </button>
        </div>
      </div>
      <div className="push-row">
        <label className="field-label" htmlFor={`${id}-scale`}>
          Plate size
        </label>
        <span className="num push-scale">{scale}%</span>
      </div>
      <input
        id={`${id}-scale`}
        className="range"
        type="range"
        min={SCALE_MIN}
        max={SCALE_MAX}
        step={1}
        value={scale}
        disabled={stale}
        onChange={(e) => set(floorsDelta, Number(e.target.value))}
      />
      <div className="actions">
        <button type="button" className="button" onClick={() => s().resetPush()} disabled={!push}>
          Reset
        </button>
      </div>
      {failed ? (
        <p className="message is-fail" role="alert">
          <AlertIcon />
          <span>This push could not be computed. Try a smaller change.</span>
        </p>
      ) : null}
      {note ? (
        <p className="message is-info" role="status">
          <InfoIcon />
          <span>{note}</span>
        </p>
      ) : null}
      {pushed?.notes.length ? <p className="field-hint">{pushed.notes.join(' ')}</p> : null}
    </div>
  );
}

function Compare({ result, a }: { result: EngineResult; a: Design }) {
  const compare = useResultsStore((s) => s.compare);
  const s = useResultsStore.getState;
  const others = result.designs.filter((d) => d.available && d.id !== a.id);
  const b = others.find((d) => d.id === compare) ?? null;
  if (!others.length) return null;
  return (
    <div className="compare">
      <div className="segmented compare-pick" role="group" aria-label="Compare with">
        <button type="button" className="segment-button" aria-pressed={compare === null} onClick={() => s().setCompare(null)}>
          Off
        </button>
        {others.map((d) => (
          <button key={d.id} type="button" className="segment-button" aria-pressed={compare === d.id} onClick={() => s().setCompare(d.id)}>
            {d.id}
          </button>
        ))}
      </div>
      {b ? (
        <>
          <p className="compare-sentence num">{compareSentence(a, b)}</p>
          <div className="table-scroll is-short" tabIndex={0} role="region" aria-label={`Design ${a.id} beside design ${b.id}`}>
            <table className="compare-table num">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Figure</span>
                  </th>
                  <th scope="col">
                    <span className="compare-id">{a.id}</span>
                    <span className="compare-name">{a.name}</span>
                  </th>
                  <th scope="col">
                    <span className="compare-id">{b.id}</span>
                    <span className="compare-name">{b.name}</span>
                  </th>
                  <th scope="col">
                    {a.id} minus {b.id}
                  </th>
                </tr>
              </thead>
              <tbody>
                {compareRows(a, b).map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td className={r.better === 'a' ? 'is-better' : undefined}>
                      {r.a}
                      {r.better === 'a' ? <span className="sr-only"> (more)</span> : null}
                    </td>
                    <td className={r.better === 'b' ? 'is-better' : undefined}>
                      {r.b}
                      {r.better === 'b' ? <span className="sr-only"> (more)</span> : null}
                    </td>
                    <td className={`compare-diff${/^[+−]/.test(r.diff) ? '' : ' is-word'}`}>{r.diff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="field-hint">Bold marks the larger floor area, ratio and {a.saleableWord} area, and fewer failed checks. The map outlines design {b.id} beside {a.id}.</p>
        </>
      ) : null}
    </div>
  );
}

/** Compare two designs, and push the selected one past what the engine offered. */
export function CompareAndPush() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  if (!result) return null;
  const base = result.designs.find((d) => d.id === selected) ?? null;
  const shown = shownDesign({ result, selected, pushed });
  if (!base || !shown) return null;
  const offered = result.designs.filter((d) => d.available).length;
  return (
    <section className="section is-stack" aria-label="Compare and push">
      {offered > 1 ? (
        <details className="disclosure sub">
          <summary className="disclosure-summary">
            <h2 className="sub-title">Compare with another design</h2>
          </summary>
          <div className="disclosure-body">
            <Compare result={result} a={shown} />
          </div>
        </details>
      ) : null}
      <details className="disclosure sub">
        <summary className="disclosure-summary">
          <h2 className="sub-title">Push design {base.id}</h2>
        </summary>
        <div className="disclosure-body">
          <PushControls base={base} />
        </div>
      </details>
    </section>
  );
}

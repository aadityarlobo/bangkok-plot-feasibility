// The designs the engine offers, the selected one's push controls, checklist and floor-by-floor table,
// and a side-by-side comparison of two designs.

import { useId } from 'react';
import type { CheckRow, Design, DesignId, EngineResult } from '../engine';
import { MODEL } from '../rules';
import { shownDesign, useResultsStore } from '../state/results';
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon, MinusIcon, PlusIcon } from './icons';
import { compareRows, designLine, floorsText, floorTable, metres1, area, passCount, TRACK_LABEL } from './view/model';

const SCALE_MIN = Math.round(MODEL.plateScaleMin * 100);
const SCALE_MAX = Math.round(MODEL.plateScaleMax * 100);

function DesignCard({ d, selected, onSelect }: { d: Design; selected: boolean; onSelect(): void }) {
  const checks = passCount(d.checklist);
  if (!d.available) {
    return (
      <div className="design-card is-unavailable" aria-disabled="true">
        <p className="card-title">
          <span className="card-id">{d.id}</span>
          {d.name}
        </p>
        <p className="card-line">Does not fit: {d.reasons[0] ?? 'no reason given.'}</p>
      </div>
    );
  }
  return (
    <button type="button" className={`design-card${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={onSelect}>
      <span className="card-title">
        <span className="card-id">{d.id}</span>
        {d.name}
      </span>
      <span className="card-figs num">
        {floorsText(d.floorsCount)}, {metres1(d.height.roofDeck)}
      </span>
      <span className="card-area num">{area(d.floorArea)}</span>
      <span className={`card-checks${checks.allPass ? '' : ' is-fail'}`}>
        {checks.allPass ? <CheckIcon /> : <CrossIcon />}
        {checks.text}
      </span>
      <span className="card-line">{designLine(d)}</span>
    </button>
  );
}

function StatusPill({ pass }: { pass: boolean | null }) {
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

export function Checklist({ rows }: { rows: readonly CheckRow[] }) {
  return (
    <ul className="checklist">
      {rows.map((c, i) => (
        <li key={`${c.ruleId}-${i}`} className={`check-row${c.pass === null ? ' is-note' : c.pass ? '' : ' is-fail'}`}>
          <StatusPill pass={c.pass} />
          <div className="check-body">
            <p className="check-label">{c.label}</p>
            <p className="check-figs">
              <span className="check-key">Required</span> {c.required}
            </p>
            <p className="check-figs">
              <span className="check-key">{c.pass === null ? 'Here' : 'Provided'}</span> {c.provided}
            </p>
            {c.note ? <p className={`check-note${c.pass === false ? ' is-fail' : ''}`}>{c.note}</p> : null}
          </div>
        </li>
      ))}
    </ul>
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
      <p className="field-hint">Change the offered design and see which rules it breaks. This does not change the inputs.</p>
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
        aria-describedby={`${id}-scale-hint`}
        onChange={(e) => set(floorsDelta, Number(e.target.value))}
      />
      <p className="field-hint" id={`${id}-scale-hint`}>
        Every plate scaled about its centre, {SCALE_MIN} to {SCALE_MAX}% of its width.
      </p>
      <div className="actions">
        <button type="button" className="button" onClick={() => s().resetPush()} disabled={!push}>
          Reset to the offered design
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
            With {d.id}
          </button>
        ))}
      </div>
      {b ? (
        <div className="table-scroll is-short" tabIndex={0} role="region" aria-label={`Design ${a.id} beside design ${b.id}`}>
          <table className="compare-table num">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Figure</span></th>
                <th scope="col">{a.id}. {a.name}</th>
                <th scope="col">{b.id}. {b.name}</th>
              </tr>
            </thead>
            <tbody>
              {compareRows(a, b).map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.a}</td>
                  <td>{r.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function DesignsSection() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const s = useResultsStore.getState;
  if (!result) return null;
  const base = result.designs.find((d) => d.id === selected) ?? null;
  const shown = shownDesign({ result, selected, pushed });
  const available = result.designs.filter((d) => d.available);
  const tracks = result.tracks ? [result.tracks.tower, result.tracks.lowrise] : [];
  return (
    <section className="section" aria-labelledby="designs-heading">
      <div className="section-head">
        <h2 id="designs-heading" className="section-title">Designs that fit</h2>
        <span className="section-aside">{available.length === 1 ? '1 offered' : `${available.length} offered`}</span>
      </div>
      <div className="design-grid">
        {result.designs.map((d) => (
          <DesignCard key={d.id} d={d} selected={d.id === selected} onSelect={() => s().selectDesign(d.id as DesignId)} />
        ))}
      </div>
      {available.length < 2 ? (
        <div className="message is-info">
          <InfoIcon />
          <div>
            <p>{available.length === 0 ? 'No design fits this plot.' : 'Only one design fits this plot.'}</p>
            {tracks
              .filter((t) => !t.allowed)
              .map((t) => (
                <p key={t.id}>
                  {TRACK_LABEL[t.id]}: {t.reasons.join(' ') || 'not allowed.'}
                </p>
              ))}
          </div>
        </div>
      ) : null}
      {base && shown ? (
        <>
          {available.length > 1 ? (
            <details className="disclosure sub">
              <summary className="disclosure-summary">
                <h3 className="sub-title">Compare two designs</h3>
              </summary>
              <div className="disclosure-body">
                <Compare result={result} a={shown} />
              </div>
            </details>
          ) : null}
          <details className="disclosure sub">
            <summary className="disclosure-summary">
              <h3 className="sub-title">Push design {base.id}</h3>
            </summary>
            <div className="disclosure-body">
              <PushControls base={base} />
            </div>
          </details>
          <div className="sub-block">
            <div className="sub-head">
              <h3 className="sub-title">Checklist, design {shown.id}{shown.pushed ? ' pushed' : ''}</h3>
              <span className={`section-aside${passCount(shown.checklist).allPass ? '' : ' is-fail'}`}>{passCount(shown.checklist).text}</span>
            </div>
            <Checklist rows={shown.checklist} />
          </div>
          <div className="sub-block">
            <h3 className="sub-title">Floor by floor</h3>
            <FloorTable design={shown} />
          </div>
        </>
      ) : null}
    </section>
  );
}

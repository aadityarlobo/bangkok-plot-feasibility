// The headline strip above the results: the selected design's key numbers and one sentence on what
// limits the plot. Fixed size, tabular figures, so nothing moves when the numbers change.

import { shownDesign, useResultsStore } from '../state/results';
import { useCaseStore } from '../state/store';
import { AlertIcon } from './icons';
import { headlineView, passCount, TRACK_LABEL } from './view/model';

function splitUnit(value: string): [string, string] {
  const m = /^(.*?)( sq m| m)$/.exec(value);
  return m ? [m[1], m[2]] : [value, ''];
}

export function Headline() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const stale = useResultsStore((s) => s.stale);
  const problems = useResultsStore((s) => s.problems);
  const push = useResultsStore((s) => s.push);
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  if (!closed) return null;

  const design = shownDesign({ result, selected, pushed });
  const track = design && result?.tracks ? result.tracks[design.track] : null;
  const view = design ? headlineView(design, track) : null;
  const checks = design ? passCount(design.checklist) : null;
  const pending = push !== null && pushed === null;
  const status = problems.length ? null : stale || pending ? 'Updating' : null;

  return (
    <section className={`headline${stale || pending ? ' is-stale' : ''}`} aria-label="Selected design in numbers">
      <div className="headline-top">
        <p className="headline-title">
          {view ? view.title : result ? 'No design fits this plot' : 'Working out the rules'}
          {design ? <span className="tag">{TRACK_LABEL[design.track]}</span> : null}
        </p>
        <p className="headline-status" aria-live="polite">
          {status ? <span className="status-dot" aria-hidden="true" /> : null}
          {status ?? ''}
        </p>
      </div>
      <dl className="headline-figures num">
        {(view?.figures ?? []).map((f) => {
          const [n, unit] = splitUnit(f.value);
          return (
            <div key={f.label} className="headline-figure" title={f.hint}>
              <dt>{f.label}</dt>
              <dd>
                {n}
                {unit ? <span className="unit">{unit}</span> : null}
              </dd>
            </div>
          );
        })}
        {view && checks ? (
          <div className="headline-figure" title="Pass or fail rows of the checklist; notes are not counted.">
            <dt>Checks</dt>
            <dd className={checks.allPass ? '' : 'is-fail'}>
              {checks.pass}
              <span className="unit"> of {checks.total}</span>
            </dd>
          </div>
        ) : null}
        {!view
          ? ['Floor area', 'Floors', 'Height', 'Floor area ratio', 'Sellable', 'Checks'].map((l) => (
              <div key={l} className="headline-figure is-empty">
                <dt>{l}</dt>
                <dd>-</dd>
              </div>
            ))
          : null}
      </dl>
      {problems.length ? (
        <p className="headline-sentence is-fail" role="alert">
          <AlertIcon />
          <span>{[...new Set(problems.map((p) => p.message))].join(' ')} The figures above are from the last valid outline.</span>
        </p>
      ) : (
        <p className="headline-sentence">{view ? view.sentence : result ? (result.designs.find((d) => d.reasons.length)?.reasons[0] ?? '') : 'The engine is reading the plot.'}</p>
      )}
    </section>
  );
}

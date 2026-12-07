// The headline strip above the results: the selected design's key numbers and one sentence on what
// limits the plot. Fixed size, tabular figures, so nothing moves when the numbers change. A figure with
// a definition is a button: tap, click or Enter shows the definition; Escape or a second press hides it.

import { useEffect, useId, useRef, useState } from 'react';
import { shownDesign, useResultsStore } from '../state/results';
import { useCaseStore } from '../state/store';
import { AlertIcon } from './icons';
import { firstProblem, headlineView, problemSentence, TRACK_LABEL, trackRefusal, type Figure } from './view/model';

const EMPTY = ['Floor area', 'Floors', 'Height', 'Floor area ratio', 'Sellable', 'Checks'];

function splitUnit(value: string): [string, string] {
  const m = /^(.*?)( sq m| m)$/.exec(value);
  return m ? [m[1], m[2]] : [value, ''];
}

function FigureCell({ f, open, onToggle }: { f: Figure; open: boolean; onToggle(): void }) {
  const id = useId();
  const [n, unit] = splitUnit(f.value);
  const body = (
    <>
      <span className="figure-label">{f.label}</span>
      <span className={`figure-value num${f.fail ? ' is-fail' : ''}`}>
        {n}
        {unit ? <span className="unit">{unit}</span> : null}
      </span>
      {f.sub ? <span className="figure-sub-value num">{f.sub}</span> : null}
    </>
  );
  if (!f.definition) return <div className="headline-figure">{body}</div>;
  return (
    <div className="headline-figure has-definition">
      <button type="button" className="figure-button" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        {body}
      </button>
      {open ? (
        <p className="definition" id={id} role="note">
          {f.definition}
        </p>
      ) : null}
    </div>
  );
}

export function Headline() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const stale = useResultsStore((s) => s.stale);
  const problems = useResultsStore((s) => s.problems);
  const push = useResultsStore((s) => s.push);
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    if (open === null) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);

  if (!closed) return null;

  const design = shownDesign({ result, selected, pushed });
  const track = design && result?.tracks ? result.tracks[design.track] : null;
  const view = design ? headlineView(design, track, result?.plot?.area ?? null) : null;
  const pending = push !== null && pushed === null;
  const problem = firstProblem(problems);
  const status = problem ? null : stale || pending ? 'Updating' : null;
  const title = problem ? 'No result' : view ? view.title : result ? 'No design fits this plot' : 'Working out the rules';

  return (
    <section ref={box} className={`headline${stale || pending ? ' is-stale' : ''}`} aria-label="Selected design in numbers">
      <div className="headline-top">
        <p className="headline-title">
          <span className="headline-name">{title}</span>
          {design && !problem ? <span className="tag">{TRACK_LABEL[design.track]}</span> : null}
        </p>
        <p className="headline-status" aria-live="polite">
          {status ? <span className="status-dot" aria-hidden="true" /> : null}
          {status ?? ''}
        </p>
      </div>
      <div className="headline-figures">
        {view
          ? view.figures.map((f, i) => <FigureCell key={f.label} f={f} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />)
          : EMPTY.map((l) => (
              <div key={l} className="headline-figure is-empty">
                <span className="figure-label">{l}</span>
                <span className="figure-value">-</span>
              </div>
            ))}
      </div>
      {problem ? (
        <p className="headline-sentence is-fail" role="alert">
          <AlertIcon />
          <span>
            {problemSentence(problem)}
            {result ? ' The greyed figures are for the outline before this change.' : ''}
          </span>
        </p>
      ) : (
        <p className="headline-sentence">{view ? view.sentence : result ? (trackRefusal(result) ?? '') : ''}</p>
      )}
    </section>
  );
}

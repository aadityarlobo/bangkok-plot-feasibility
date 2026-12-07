// The plot: its area in sq m and in rai, ngan and square wah, and the drawing actions.

import { useCaseStore } from '../state/store';
import { useResultsStore } from '../state/results';
import { formatOneDp, formatRaiNganWah } from '../data/units';
import { exampleCase } from './examplePlot';
import { PenIcon, RedoIcon, TrashIcon, UndoIcon } from './icons';
import { usePlotFigures } from './usePlotFigures';
import { PLOT_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';

export function PlotSection({ ready }: { ready: boolean }) {
  const drawing = useCaseStore((s) => s.drawing);
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const selectedCorner = useCaseStore((s) => s.selectedCorner);
  const cornerNumber = useCaseStore((s) => s.inputs.plot.findIndex((c) => c.id === s.selectedCorner) + 1);
  const canUndo = useCaseStore((s) => s.past.length > 0);
  const canRedo = useCaseStore((s) => s.future.length > 0);
  const committedArea = useResultsStore((s) => s.committed?.plot?.area ?? null);
  const s = useCaseStore.getState;
  const f = usePlotFigures();
  // A crossing outline has no meaningful area: show the last settled plot's, greyed, or nothing.
  const shown = f.crosses ? committedArea : f.area;

  return (
    <section className="section" aria-labelledby="plot-heading">
      <div className="section-head">
        <h2 id="plot-heading" className="section-title">Plot</h2>
        <div className="icon-row">
          <button type="button" className="icon-button" onClick={() => s().undo()} disabled={!canUndo} aria-label="Undo" title="Undo">
            <UndoIcon />
          </button>
          <button type="button" className="icon-button" onClick={() => s().redo()} disabled={!canRedo} aria-label="Redo" title="Redo">
            <RedoIcon />
          </button>
        </div>
      </div>

      {!closed && !drawing ? (
        <p className="lead">Draw a plot, or load an example.</p>
      ) : (
        <div className={`figure${f.crosses ? ' is-stale' : ''}`} aria-live="polite">
          <p className="figure-main num">{shown === null ? (closed ? '-' : 'No outline yet') : `${formatOneDp(shown)} sq m`}</p>
          <p className="figure-sub num">
            {shown === null ? `${f.corners === 1 ? '1 corner' : `${f.corners} corners`}` : `${formatRaiNganWah(shown)}, ${f.corners} corners`}
          </p>
        </div>
      )}
      {!drawing ? <ProblemNote codes={PLOT_PROBLEMS} /> : null}

      {drawing ? (
        <>
          <p className="field-hint">Close on the first corner or press Enter.</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => s().cancelDrawing()}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button type="button" className={`button${closed ? '' : ' is-primary'}`} onClick={() => s().startDrawing()} disabled={!ready}>
            <PenIcon />
            {closed ? 'Redraw' : 'Draw plot'}
          </button>
          <button type="button" className="button" onClick={() => s().loadCase(exampleCase(s().inputs))} disabled={!ready}>
            Load example
          </button>
          {closed ? (
            <button type="button" className="button is-quiet" onClick={() => s().clearPlot()}>
              Clear
            </button>
          ) : null}
        </div>
      )}
      {closed && !drawing && selectedCorner ? (
        <div className="corner-row">
          <span>Corner {cornerNumber} selected</span>
          <button type="button" className="button is-quiet is-small" onClick={() => s().removeCorner(selectedCorner)} disabled={f.corners <= 3} title={f.corners <= 3 ? 'A plot needs at least 3 corners.' : undefined}>
            <TrashIcon />
            Remove
          </button>
        </div>
      ) : null}
    </section>
  );
}

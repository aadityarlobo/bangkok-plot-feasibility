// The plot: its area in sq m and in rai, ngan and square wah, and the drawing actions.

import { useCaseStore } from '../state/store';
import { formatRaiNganWah, formatWhole } from '../data/units';
import { exampleCase } from './examplePlot';
import { AlertIcon, PenIcon, RedoIcon, TrashIcon, UndoIcon } from './icons';
import { usePlotFigures } from './usePlotFigures';
import { PLOT_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';

export function PlotSection() {
  const drawing = useCaseStore((s) => s.drawing);
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const selectedCorner = useCaseStore((s) => s.selectedCorner);
  const canUndo = useCaseStore((s) => s.past.length > 0);
  const canRedo = useCaseStore((s) => s.future.length > 0);
  const s = useCaseStore.getState;
  const f = usePlotFigures();
  const shown = f.crosses ? f.lastValidArea : f.area;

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
        <p className="lead">Draw the plot on the map, corner by corner, or start from an example on Sukhumvit Soi 49.</p>
      ) : (
        <div className={`figure${f.crosses ? ' is-stale' : ''}`} aria-live="polite">
          <p className="figure-main num">{shown === null ? 'Place 3 corners' : `${formatWhole(shown)} sq m`}</p>
          <p className="figure-sub num">
            {shown === null ? `${f.corners} placed` : `${formatRaiNganWah(shown)}, ${f.corners} corners`}
          </p>
        </div>
      )}
      {f.crosses ? (
        <p className="message is-fail" role="alert">
          <AlertIcon />
          <span>The outline crosses itself. Move a corner to untangle it; the figures above are from the last valid outline.</span>
        </p>
      ) : null}
      {!drawing ? <ProblemNote codes={PLOT_PROBLEMS} /> : null}

      {drawing ? (
        <div className="actions">
          <button type="button" className="button is-primary" onClick={() => s().finishDrawing()} disabled={f.corners < 3}>
            Finish outline
          </button>
          <button type="button" className="button" onClick={() => s().cancelDrawing()}>Cancel</button>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className={`button${closed ? '' : ' is-primary'}`} onClick={() => s().startDrawing()}>
            <PenIcon />
            {closed ? 'Redraw' : 'Draw plot'}
          </button>
          <button type="button" className="button" onClick={() => s().loadCase(exampleCase(s().inputs))}>
            Load example
          </button>
          {closed ? (
            <button type="button" className="button is-quiet" onClick={() => s().clearPlot()}>
              Clear
            </button>
          ) : null}
        </div>
      )}
      {closed && !drawing ? (
        <div className="actions">
          <button
            type="button"
            className="button is-quiet"
            onClick={() => selectedCorner && s().removeCorner(selectedCorner)}
            disabled={!selectedCorner || f.corners <= 3}
          >
            <TrashIcon />
            Remove selected corner
          </button>
        </div>
      ) : null}
      {drawing || closed ? (
        <p className="field-hint">
          {drawing
            ? 'Click or tap the map to place corners. Close on the first corner, press Enter or use Finish.'
            : 'Drag a corner to move it. Use the small handle on an edge to add a corner. Select a corner and press Delete to remove it.'}
        </p>
      ) : null}
    </section>
  );
}

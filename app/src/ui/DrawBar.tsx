// Shown over the map while drawing: the live corner count and area, Finish and Cancel.

import { formatWhole } from '../data/units';
import { useCaseStore } from '../state/store';
import { usePlotFigures } from './usePlotFigures';

export function DrawBar() {
  const drawing = useCaseStore((s) => s.drawing);
  const f = usePlotFigures();
  if (!drawing) return null;
  const s = useCaseStore.getState;
  return (
    <div className="draw-bar glass" role="status">
      <p className="draw-text num">
        {f.corners < 3 ? `Tap the map to place corner ${f.corners + 1}` : f.crosses ? 'The outline crosses itself' : `${f.corners} corners, ${formatWhole(f.area ?? 0)} sq m`}
      </p>
      <div className="draw-actions">
        <button type="button" className="button is-primary" onClick={() => s().finishDrawing()} disabled={f.corners < 3}>
          Finish
        </button>
        <button type="button" className="button" onClick={() => s().cancelDrawing()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

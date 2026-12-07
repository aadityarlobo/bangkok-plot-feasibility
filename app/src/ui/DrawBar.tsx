// Shown over the map while drawing: what to do next or what is wrong, Finish and Cancel. Finish stays
// disabled, with the reason, until the outline is closed, inside the zone and within the size limits.

import { useEffect, useId, useRef, useState } from 'react';
import { useCaseStore } from '../state/store';
import { useViewStore } from '../state/view';
import { useResultsStore } from '../state/results';
import { drawState } from '../state/drawCheck';

export function DrawBar() {
  const drawing = useCaseStore((s) => s.drawing);
  const draft = useCaseStore((s) => s.draft);
  const zone = useCaseStore((s) => s.site?.zone ?? null);
  const zoom = useViewStore((s) => s.zoom);
  const orbitUsed = useViewStore((s) => s.orbitUsed);
  const dimension = useCaseStore((s) => s.dimension);
  const hasResult = useResultsStore((s) => s.result?.tracks != null);
  const id = useId();
  const [tip, setTip] = useState(false);
  const was = useRef(drawing);
  // Once, right after an outline is finished: how to edit it, for 4 s.
  useEffect(() => {
    const finished = was.current && !drawing && useCaseStore.getState().inputs.plot.length >= 3;
    was.current = drawing;
    if (!finished) return;
    setTip(true);
    const t = window.setTimeout(() => setTip(false), 4000);
    return () => window.clearTimeout(t);
  }, [drawing]);
  if (!drawing) {
    if (tip) {
      return (
        <div className="draw-bar glass is-tip" role="status">
          <p className="draw-text">Drag a corner to move it; tap an edge's middle dot to add one.</p>
        </div>
      );
    }
    // Once a result is shown in 3D, until the first drag that turns the view (this session only).
    return hasResult && dimension === '3d' && !orbitUsed ? (
      <div className="draw-bar glass is-tip" role="status">
        <p className="draw-text">{window.matchMedia('(pointer: coarse)').matches ? 'Drag to turn the view. Use two fingers to move the map.' : 'Drag to turn the view. Right-drag to move the map.'}</p>
      </div>
    ) : null;
  }
  const s = useCaseStore.getState;
  const st = drawState(
    draft.map((c) => c.at),
    zoom,
    zone,
  );
  return (
    <div className="draw-bar glass" role="status">
      <p className={`draw-text num${st.problem ? ' is-fail' : ''}`} aria-live="polite">
        {st.text}
      </p>
      {st.blocked ? (
        <p className="sr-only" id={id}>
          Finish is unavailable: {st.blocked}
        </p>
      ) : null}
      <div className="draw-actions">
        <button type="button" className="button is-primary" onClick={() => s().finishDrawing()} disabled={st.blocked !== null} aria-describedby={st.blocked ? id : undefined} title={st.blocked ?? undefined}>
          Finish
        </button>
        <button type="button" className="button" onClick={() => s().cancelDrawing()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

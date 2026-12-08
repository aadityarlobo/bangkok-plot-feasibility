// Shown over the map while drawing: what to do next or what is wrong, and the way out.
// Corner by corner: Finish stays disabled, with the reason, until the outline is closed, inside the zone and
// within the size limits; the Snap switch turns corner snapping off (as holding Alt does).
// From the road: the step (start, frontage, depth), a hint when something is refused or the road bends,
// Back and Cancel. From a building: what to press, and Cancel. From a deed: where to press, the turn
// buttons and Cancel (back to the reading).

import { useEffect, useId, useRef, useState } from 'react';
import { useCaseStore } from '../state/store';
import { DRAW_MIN_ZOOM, ORBIT_TIP_MS, useViewStore } from '../state/view';
import { useResultsStore } from '../state/results';
import { drawState } from '../state/drawCheck';
import { useDrawFlow, type RoadStep } from '../state/drawFlow';
import { TURN_STEP_DEG, useDeedStore } from '../deed/deedStore';
import { TurnLeftIcon, TurnRightIcon } from './icons';

const coarse = (): boolean => window.matchMedia('(pointer: coarse)').matches;

function roadText(step: RoadStep): string {
  const touch = coarse();
  if (step === 'start') return touch ? 'Tap the road edge where the plot starts.' : 'Press the road edge where the plot starts.';
  if (step === 'frontage') return touch ? 'Tap where the frontage ends along the road.' : 'Move along the road and press where the frontage ends.';
  return touch ? 'Tap how far the plot goes back from the road.' : 'Move into the block and press to set the depth.';
}

/** The Snap switch: on by default; holding Alt does the same for one move. */
export function SnapSwitch({ compact = false }: { compact?: boolean }) {
  const on = useCaseStore((s) => s.snapOn);
  const id = useId();
  return (
    <label className={`switch snap-switch${compact ? ' is-compact' : ''}`} htmlFor={id} title="Pull corners onto road and building lines. Hold Alt to place freely.">
      <span className="switch-label">Snap</span>
      <input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => useCaseStore.getState().setSnapOn(e.target.checked)} />
      <span className="switch-track" aria-hidden="true" />
    </label>
  );
}

export function DrawBar() {
  const drawing = useCaseStore((s) => s.drawing);
  const way = useCaseStore((s) => s.drawWay);
  const draft = useCaseStore((s) => s.draft);
  const zone = useCaseStore((s) => s.site?.zone ?? null);
  const zoom = useViewStore((s) => s.zoom);
  const orbitTipDone = useViewStore((s) => s.orbitTipDone);
  const dimension = useCaseStore((s) => s.dimension);
  const hasResult = useResultsStore((s) => s.result?.tracks != null);
  const step = useDrawFlow((s) => s.step);
  const hint = useDrawFlow((s) => s.hint);
  const problem = useDrawFlow((s) => s.problem);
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
  // The view tip: once a result is shown in 3D, until the first drag of the map or 6 s.
  const orbitTip = !drawing && !tip && hasResult && dimension === '3d' && !orbitTipDone;
  useEffect(() => {
    if (!orbitTip) return;
    const t = window.setTimeout(() => useViewStore.getState().endOrbitTip(), ORBIT_TIP_MS);
    return () => window.clearTimeout(t);
  }, [orbitTip]);
  if (!drawing) {
    if (tip) {
      return (
        <div className="draw-bar glass is-tip" role="status">
          <p className="draw-text">Drag a corner to move it; drag or tap an edge's middle dot to add one.</p>
        </div>
      );
    }
    return orbitTip ? (
      <div className="draw-bar glass is-tip is-orbit-tip" role="status">
        <p className="draw-text">{coarse() ? 'Drag to move the map. Turn or tilt it with two fingers.' : 'Drag to move the map. Right-drag or Ctrl-drag to turn it, or drag the compass.'}</p>
      </div>
    ) : null;
  }
  const s = useCaseStore.getState;
  const cancel = (
    <button type="button" className="button" onClick={() => s().cancelDrawing()}>
      Cancel
    </button>
  );

  if (way !== 'corners') {
    const tooFar = zoom < DRAW_MIN_ZOOM;
    const text = tooFar
      ? 'Zoom in to a street first.'
      : way === 'road'
        ? roadText(step)
        : way === 'deed'
          ? coarse()
            ? 'Tap where the plot meets its road.'
            : 'Move the plot to its road and press to place it.'
          : coarse()
            ? 'Tap a building to start from its outline.'
            : 'Press a building to start from its outline.';
    const turn = (deg: number) => useDeedStore.getState().turn(deg);
    return (
      <div className="draw-bar glass" role="status">
        <div className="draw-lines">
          <p className="draw-text" aria-live="polite">
            {text}
          </p>
          {hint && !tooFar ? (
            <p className={`draw-hint${problem ? ' is-fail' : ''}`} aria-live="polite">
              {hint}
            </p>
          ) : null}
        </div>
        <div className="draw-actions">
          {way === 'deed' ? (
            <>
              <button type="button" className="icon-button" onClick={() => turn(-TURN_STEP_DEG)} aria-label={`Turn ${TURN_STEP_DEG} degrees anticlockwise`} title={`Turn ${TURN_STEP_DEG}° anticlockwise`}>
                <TurnLeftIcon />
              </button>
              <button type="button" className="icon-button" onClick={() => turn(TURN_STEP_DEG)} aria-label={`Turn ${TURN_STEP_DEG} degrees clockwise`} title={`Turn ${TURN_STEP_DEG}° clockwise`}>
                <TurnRightIcon />
              </button>
            </>
          ) : null}
          {way === 'road' && step !== 'start' ? (
            <button type="button" className="button" onClick={() => useDrawFlow.getState().back()}>
              Back
            </button>
          ) : null}
          {cancel}
        </div>
      </div>
    );
  }

  const st = drawState(
    draft.map((c) => c.at),
    zoom,
    zone,
  );
  return (
    <div className="draw-bar glass" role="status">
      {hint ? (
        // A refused press says why for a moment, under the count.
        <div className="draw-lines">
          <p className={`draw-text num${st.problem ? ' is-fail' : ''}`}>{st.text}</p>
          <p className="draw-hint" aria-live="polite">
            {hint}
          </p>
        </div>
      ) : (
        <p className={`draw-text num${st.problem ? ' is-fail' : ''}`} aria-live="polite">
          {st.text}
        </p>
      )}
      {st.blocked ? (
        <p className="sr-only" id={id}>
          Finish is unavailable: {st.blocked}
        </p>
      ) : null}
      <div className="draw-actions">
        <SnapSwitch compact />
        <button type="button" className="button is-primary" onClick={() => s().finishDrawing()} disabled={st.blocked !== null} aria-describedby={st.blocked ? id : undefined} title={st.blocked ?? undefined}>
          Finish
        </button>
        {cancel}
      </div>
    </div>
  );
}

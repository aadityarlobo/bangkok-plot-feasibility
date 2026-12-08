// The plot: its area in sq m and in rai, ngan and square wah, the ways to make it (from the title deed first,
// then from the road, corner by corner, from a building) and the example. A plot made from the road keeps Frontage and Depth
// fields while it is still that untouched rectangle; the deed area reshapes such a rectangle to match, and
// otherwise stays as a comparison line. Undo steps back through all of these, fields included.

import { usePending, waitReason } from '../state/pending';
import { useId, useState } from 'react';
import { useCaseStore, untouchedRoadShape, type DrawWay } from '../state/store';
import { useResultsStore } from '../state/results';
import { formatOneDp, formatRaiNganWah, toRaiNganWah } from '../data/units';
import { deedComparison } from './deedText';
import { shownRoadName } from '../data/placeNames';
import { MAX_SIDE_M, MIN_SIDE_M, samePlot } from '../state/roadRect';
import { exampleCase } from './examplePlot';
import { InfoIcon, PenIcon, RedoIcon, TrashIcon, UndoIcon } from './icons';
import { usePlotFigures } from './usePlotFigures';
import { PLOT_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';
import { NumberField } from './controls/NumberField';
import { Segmented } from './controls/Segmented';
import { Switch } from './controls/Switch';
import { DeedEntry } from '../deed/DeedEntry';
import { DeedReview } from '../deed/DeedReview';
import { useDeedStore } from '../deed/deedStore';

const WAYS: { way: Exclude<DrawWay, 'deed'>; label: string }[] = [
  { way: 'road', label: 'From the road' },
  { way: 'corners', label: 'Corner by corner' },
  { way: 'building', label: 'From a building' },
];

const DRAWING_HELP: Record<DrawWay, string> = {
  deed: 'Keyboard: move the map with the arrow keys, then press Space to place the plot at the cross. Escape goes back to the reading.',
  road: 'Keyboard: move the map with the arrow keys, then press Space at the cross for the start, the frontage end and the depth.',
  corners: 'Close on the first corner or press Enter. Hold Alt to place a corner without snapping.',
  building: 'Keyboard: move the map with the arrow keys, then press Space with the cross on a building.',
};

/** Why the plot buttons wait (site data, then the map), or null when they work. */
function useWaiting(): string | null {
  return usePending((p) => waitReason(p));
}

/** A press now, or as soon as loading ends. */
const pressWhenReady = (action: () => void) => usePending.getState().press(action);

function WaitNote({ waiting }: { waiting: string | null }) {
  return waiting ? (
    <p className="field-hint wait-note" role="status">
      {waiting}. A press now runs when it is ready.
    </p>
  ) : null;
}

function WayButtons({ onPick, waiting }: { onPick?: () => void; waiting: string | null }) {
  const s = useCaseStore.getState;
  return (
    <>
      {WAYS.map(({ way, label }) => (
        <button
          key={way}
          type="button"
          className={`button${waiting ? ' is-waiting' : ''}`}
          onClick={() => {
            onPick?.();
            pressWhenReady(() => s().startDrawing(way));
          }}
          aria-disabled={waiting ? true : undefined}
        >
          {label}
        </button>
      ))}
    </>
  );
}

type DeedUnit = 'sqm' | 'thai';
const DEED_UNITS: readonly { value: DeedUnit; label: string }[] = [
  { value: 'sqm', label: 'sq m' },
  { value: 'thai', label: 'rai, ngan, wah' },
];

/** One plain number box for the rai, ngan, wah entry: whole numbers, or one decimal for wah. */
function UnitBox({ label, value, max, decimals, onChange }: { label: string; value: number | null; max: number; decimals: 0 | 1; onChange(v: number | null): void }) {
  const id = useId();
  const show = (v: number | null) => (v === null ? '' : decimals ? formatOneDp(v).replace(/,/g, '') : String(v));
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  const [synced, setSynced] = useState(value);
  if (!focused && value !== synced) {
    setSynced(value);
    setText(show(value));
  }
  const pattern = decimals ? /^\d*(?:\.\d?)?$/ : /^\d*$/;
  const n = text.trim() === '' ? null : Number(text);
  const bad = !pattern.test(text.trim()) || (n !== null && (Number.isNaN(n) || n > max));
  return (
    <div className="unit-box">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className={`stepper is-plain${bad ? ' is-invalid' : ''}`}>
        <div className="stepper-input">
          <input
            id={id}
            inputMode={decimals ? 'decimal' : 'numeric'}
            value={text}
            aria-invalid={bad || undefined}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              if (!bad) setText(show(value));
            }}
            onChange={(e) => {
              const t = e.target.value;
              setText(t);
              const v = t.trim() === '' ? null : Number(t);
              if (pattern.test(t.trim()) && (v === null || (!Number.isNaN(v) && v <= max))) {
                setSynced(v);
                onChange(v);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

function DeedArea({ area }: { area: number | null }) {
  const deed = useCaseStore((s) => s.deedArea);
  const rect = useCaseStore((s) => untouchedRoadShape(s));
  const [unit, setUnit] = useState<DeedUnit>('sqm');
  const s = useCaseStore.getState;
  const parts = deed === null ? null : toRaiNganWah(deed);
  // The three boxes are read together: an empty box counts as 0 while another holds a number.
  const [thai, setThai] = useState<[number | null, number | null, number | null]>(parts ? [parts.rai, parts.ngan, parts.wah] : [null, null, null]);
  const [seen, setSeen] = useState(deed);
  if (deed !== seen) {
    setSeen(deed);
    const fromDeed = deed === null ? null : toRaiNganWah(deed);
    const current = thai.every((v) => v === null) ? null : (thai[0] ?? 0) * 1600 + (thai[1] ?? 0) * 400 + (thai[2] ?? 0) * 4;
    if (current === null || deed === null || Math.abs(current - deed) > 1e-6) setThai(fromDeed ? [fromDeed.rai, fromDeed.ngan, fromDeed.wah] : [null, null, null]);
  }
  const setPart = (i: 0 | 1 | 2, v: number | null) => {
    const next: [number | null, number | null, number | null] = [...thai];
    next[i] = v;
    setThai(next);
    const sqm = next.every((x) => x === null) ? null : (next[0] ?? 0) * 1600 + (next[1] ?? 0) * 400 + (next[2] ?? 0) * 4;
    s().setDeedArea(sqm);
  };

  let line: string | null = null;
  if (deed !== null && area !== null) {
    const c = deedComparison(area, deed);
    line = c.text;
    if (rect && !c.matches) {
      const depth = deed / rect.frontage;
      if (depth < MIN_SIDE_M || depth > MAX_SIDE_M) line += ` Not reshaped: at a ${formatOneDp(rect.frontage)} m frontage that needs a depth of ${formatOneDp(depth)} m.`;
    }
  }

  return (
    <div className="deed">
      <Segmented<DeedUnit> legend="Deed area" value={unit} options={DEED_UNITS} onChange={(v) => setUnit(v)} />
      {unit === 'sqm' ? (
        <NumberField label={<span className="sr-only">Deed area in sq m</span>} value={deed} min={1} max={100000} step={1} decimals={1} unit="sq m" clearable onChange={(v) => s().setDeedArea(v)} />
      ) : (
        <div className="unit-boxes">
          <UnitBox label="Rai" value={thai[0]} max={999} decimals={0} onChange={(v) => setPart(0, v)} />
          <UnitBox label="Ngan" value={thai[1]} max={3} decimals={0} onChange={(v) => setPart(1, v)} />
          <UnitBox label="Sq wah" value={thai[2]} max={99.9} decimals={1} onChange={(v) => setPart(2, v)} />
        </div>
      )}
      <p className="field-hint" aria-live="polite">
        {line ?? (rect ? 'Type the deed area to set the depth from it.' : 'Type the deed area to compare it with the drawn plot.')}
      </p>
    </div>
  );
}

function RoadFields() {
  const rect = useCaseStore((s) => untouchedRoadShape(s));
  const road = useCaseStore((s) => (rect ? (s.site?.roads.find((r) => r.id === rect.roadId) ?? null) : null));
  const s = useCaseStore.getState;
  if (!rect) return null;
  const name = road ? (shownRoadName(road.name) ?? 'the road') : 'the road';
  return (
    <div className="road-fields">
      <NumberField
        label="Frontage"
        value={rect.frontage}
        min={MIN_SIDE_M}
        max={MAX_SIDE_M}
        step={0.5}
        decimals={1}
        unit="m"
        onChange={(v) => v !== null && s().setFrontage(v)}
        hint={`Along ${name}, from the start corner.`}
      />
      <NumberField
        label="Depth"
        value={rect.depth}
        min={MIN_SIDE_M}
        max={MAX_SIDE_M}
        step={0.5}
        decimals={1}
        unit="m"
        onChange={(v) => v !== null && s().setDepth(v)}
        hint="At right angles to the road."
      />
    </div>
  );
}

export function PlotSection({ ready }: { ready: boolean }) {
  const waiting = useWaiting();
  const drawing = useCaseStore((s) => s.drawing);
  const way = useCaseStore((s) => s.drawWay);
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const fromBuilding = useCaseStore((s) => s.shape?.kind === 'building' && samePlot(s.shape.plot, s.inputs.plot));
  const selectedCorner = useCaseStore((s) => s.selectedCorner);
  const cornerNumber = useCaseStore((s) => s.inputs.plot.findIndex((c) => c.id === s.selectedCorner) + 1);
  const canUndo = useCaseStore((s) => s.past.length > 0);
  const canRedo = useCaseStore((s) => s.future.length > 0);
  const committedArea = useResultsStore((s) => s.committed?.plot?.area ?? null);
  const snapOn = useCaseStore((s) => s.snapOn);
  const deedShape = useDeedStore((s) => s.shape !== null);
  const deedBusy = useDeedStore((s) => s.phase === 'reading' || s.error !== null);
  const [redrawOpen, setRedraw] = useState(false);
  // The choice of ways closes when drawing starts or the plot goes.
  const redraw = redrawOpen && closed && !drawing;
  const s = useCaseStore.getState;
  const f = usePlotFigures();
  // A crossing outline has no meaningful area: show the last settled plot's, greyed, or nothing.
  const shown = f.crosses ? committedArea : f.area;

  return (
    <section className="section" aria-labelledby="plot-heading">
      <div className="section-head">
        <h2 id="plot-heading" className="section-title">
          Plot
        </h2>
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
        <p className="lead">Start from the title deed, or draw the plot on the map.</p>
      ) : drawing && way !== 'corners' ? null : (
        <div className={`figure${f.crosses ? ' is-stale' : ''}`} aria-live="polite">
          <p className="figure-main num">{shown === null ? (closed ? '-' : 'No outline yet') : `${formatOneDp(shown)} sq m`}</p>
          <p className="figure-sub num">{shown === null ? `${f.corners === 1 ? '1 corner' : `${f.corners} corners`}` : `${formatRaiNganWah(shown)}, ${f.corners} corners`}</p>
        </div>
      )}
      {!drawing ? <ProblemNote codes={PLOT_PROBLEMS} /> : null}
      {!drawing && fromBuilding ? (
        <ul className="notes is-plot" aria-label="Notes">
          <li>
            <InfoIcon />
            <span>Started from the building's surveyed outline. Stretch it to your plot line.</span>
          </li>
        </ul>
      ) : null}

      {drawing ? (
        <>
          <p className="field-hint">{DRAWING_HELP[way]}</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => s().cancelDrawing()}>
              Cancel
            </button>
          </div>
        </>
      ) : !closed ? (
        <>
          <DeedEntry ready={ready} />
          <div className="actions is-ways">
            <WayButtons waiting={waiting} />
            <button
              type="button"
              className={`button${waiting ? ' is-waiting' : ''}`}
              onClick={() => pressWhenReady(() => s().loadCase(exampleCase(s().inputs)))}
              aria-disabled={waiting ? true : undefined}
            >
              Load example
            </button>
          </div>
          <WaitNote waiting={waiting} />
        </>
      ) : (
        <>
          <div className="actions">
            <button type="button" className="button" onClick={() => setRedraw((v) => !v)} disabled={!ready} aria-expanded={redraw}>
              <PenIcon />
              Redraw
            </button>
            <button type="button" className="button" onClick={() => s().loadCase(exampleCase(s().inputs))} disabled={!ready}>
              Load example
            </button>
            {deedShape ? (
              <button type="button" className="button" onClick={() => useDeedStore.getState().placeAgain()} disabled={!ready}>
                Place again
              </button>
            ) : null}
            <button type="button" className="button is-quiet" onClick={() => s().clearPlot()}>
              Clear
            </button>
          </div>
          {redraw || deedBusy ? (
            <div className="redraw" role="group" aria-label="Redraw the plot">
              <DeedEntry ready={ready} />
              <div className="actions is-ways">
                <WayButtons waiting={waiting} onPick={() => setRedraw(false)} />
              </div>
            </div>
          ) : null}
        </>
      )}
      {closed && !drawing && selectedCorner ? (
        <div className="corner-row">
          <span>Corner {cornerNumber} selected</span>
          <button
            type="button"
            className="button is-quiet is-small"
            onClick={() => s().removeCorner(selectedCorner)}
            disabled={f.corners <= 3}
            title={f.corners <= 3 ? 'A plot needs at least 3 corners.' : undefined}
          >
            <TrashIcon />
            Remove
          </button>
        </div>
      ) : null}
      {closed && !drawing ? (
        <>
          <RoadFields />
          <DeedArea area={f.crosses ? null : f.area} />
          <Switch label="Snap corners" checked={snapOn} onChange={(on) => s().setSnapOn(on)} hint="Dragged corners land on road and building lines. Hold Alt to place one freely." />
        </>
      ) : null}
      <DeedReview />
    </section>
  );
}

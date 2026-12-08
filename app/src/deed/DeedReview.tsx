// The review of a deed reading: the paper with the read outline over it, corners that can be dragged, added
// and removed (with buttons and keys as well as the pointer), the road edge, the area to confirm, and what
// looks wrong. Nothing goes on the map until "Place on the map".

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { XY } from '../data/geo';
import { formatOneDp, formatRaiNganWah } from '../data/units';
import { Modal } from '../ui/Modal';
import { NumberField } from '../ui/controls/NumberField';
import { AlertIcon, PlusIcon, TrashIcon } from '../ui/icons';
import { useDeedStore } from './deedStore';
import { LENGTH_TOLERANCE, lengthMismatch, outlineProblem, SCALE_TOLERANCE, scaleMismatch } from './geometry';
import type { DeedReading, DeedWarning } from './client';
import './deed.css';

const WARNING_TEXT: Partial<Record<DeedWarning, string>> = {
  no_north: 'No north arrow was read: the top of the paper is taken as north. Turn the plot on the map if it is not.',
  no_road: 'No road edge was read. Select the corner where the road edge starts and press "Road edge from here".',
  lengths_unmatched: 'The printed edge lengths did not match the corners, so they were not compared.',
};

const pct = (share: number) => `${Math.round(share * 100)}%`;

/** The warnings for the outline and area as they stand now. */
export function reviewNotes(r: DeedReading, corners: readonly XY[], area: number | null, roadEdge: number | null, lengths: number[] | null): string[] {
  const notes: string[] = [];
  for (const w of r.warnings) {
    if (w === 'no_road' && roadEdge !== null) continue;
    const t = WARNING_TEXT[w];
    if (t) notes.push(t);
  }
  if (area !== null && !outlineProblem(corners)) {
    const lm = lengthMismatch(corners, area, lengths);
    if (lm !== null && lm > LENGTH_TOLERANCE) notes.push(`The printed edge lengths differ from the outline by up to ${pct(lm)}. Check the corners.`);
    if (r.mmPerUnit !== null && r.scale !== null) {
      const sm = scaleMismatch(corners, r.mmPerUnit, r.scale, area);
      if (sm !== null && sm > SCALE_TOLERANCE) notes.push(`At the printed scale of 1:${r.scale} the drawing is ${pct(sm)} off the size the area gives. Check the area and the scale.`);
    }
  }
  return notes;
}

function PaperView({ reading }: { reading: DeedReading }) {
  const corners = useDeedStore((s) => s.corners);
  const selected = useDeedStore((s) => s.selected);
  const roadEdge = useDeedStore((s) => s.roadEdge);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [upp, setUpp] = useState(1);
  const v = reading.view;
  const d = useDeedStore.getState;

  // Paper units per screen pixel, so handles keep their size on screen whatever the paper's.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setUpp(Math.max(v.width / r.width, v.height / r.height));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [v.width, v.height]);

  const toPaper = (clientX: number, clientY: number): XY | null => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [Math.min(reading.paper.width, Math.max(0, p.x)), Math.min(reading.paper.height, Math.max(0, p.y))];
  };
  const onDown = (i: number) => (e: PointerEvent<SVGCircleElement>) => {
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = i;
    d().select(i);
  };
  const onMove = (e: PointerEvent<SVGCircleElement>) => {
    if (drag.current === null) return;
    const p = toPaper(e.clientX, e.clientY);
    if (p) d().moveCorner(drag.current, p);
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (i: number) => (e: KeyboardEvent<SVGCircleElement>) => {
    const step = (e.shiftKey ? 10 : 2) * upp;
    const moves: Record<string, XY> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      const c = corners[i];
      d().moveCorner(i, [Math.min(reading.paper.width, Math.max(0, c[0] + m[0])), Math.min(reading.paper.height, Math.max(0, c[1] + m[1]))]);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && corners.length > 3) {
      e.preventDefault();
      d().removeCorner(i);
    }
  };

  const n = corners.length;
  const pts = corners.map((c) => c.join(',')).join(' ');
  const road = roadEdge !== null && n >= 2 ? [corners[roadEdge], corners[(roadEdge + 1) % n]] : null;
  return (
    <div className="deed-paper">
      <svg ref={svg} viewBox={`${v.x} ${v.y} ${v.width} ${v.height}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label="The paper with the outline as read">
        {reading.paper.kind === 'picture' ? (
          <image href={reading.paper.url} x={0} y={0} width={reading.paper.width} height={reading.paper.height} />
        ) : (
          <rect className="deed-blank" x={0} y={0} width={reading.paper.width} height={reading.paper.height} />
        )}
        {n >= 2 ? <polygon className="deed-outline" points={pts} /> : null}
        {road ? <line className="deed-road" x1={road[0][0]} y1={road[0][1]} x2={road[1][0]} y2={road[1][1]} /> : null}
        {corners.map((c, i) => (
          <g key={i} className={`deed-corner${selected === i ? ' is-selected' : ''}`}>
            <circle className="deed-dot" cx={c[0]} cy={c[1]} r={7 * upp} />
            <text className="deed-num" x={c[0] + 10 * upp} y={c[1] - 10 * upp} fontSize={13 * upp}>
              {i + 1}
            </text>
            <circle
              className="deed-hit"
              cx={c[0]}
              cy={c[1]}
              r={22 * upp}
              tabIndex={0}
              role="button"
              aria-label={`Corner ${i + 1}`}
              aria-pressed={selected === i}
              onFocus={() => d().select(i)}
              onPointerDown={onDown(i)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey(i)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DeedReview() {
  const phase = useDeedStore((s) => s.phase);
  const reading = useDeedStore((s) => s.reading);
  const corners = useDeedStore((s) => s.corners);
  const selected = useDeedStore((s) => s.selected);
  const roadEdge = useDeedStore((s) => s.roadEdge);
  const lengths = useDeedStore((s) => s.edgeLengthsM);
  const area = useDeedStore((s) => s.area);
  const d = useDeedStore.getState;
  const open = phase === 'review' && reading !== null;
  if (!open || !reading) return <Modal open={false} title="" onClose={() => {}}>{null}</Modal>;

  const problem = outlineProblem(corners);
  const notes = reviewNotes(reading, corners, area, roadEdge, lengths);
  const blocked = problem === 'crosses' ? 'The outline crosses itself. Move the corners so it does not.' : problem ? 'A plot needs at least 3 corners.' : area === null ? 'Type the area from the deed first.' : null;
  const read = reading.area;
  return (
    <Modal open title="Check the reading" onClose={() => d().close()} className="deed-modal">
      <div className="deed-view">
      <PaperView reading={reading} />
      {reading.paper.kind === 'pdf' ? <p className="field-hint">The PDF itself is not shown here, only the outline read from it.</p> : null}
      <p className="field-hint">Drag a corner to move it. Select one to move it with the arrow keys or remove it.</p>
      </div>
      <div className="deed-side">
      <div className="deed-tools">
        <button type="button" className="button is-small" onClick={() => d().addCorner()}>
          <PlusIcon />
          Add corner
        </button>
        <button type="button" className="button is-small" onClick={() => selected !== null && d().removeCorner(selected)} disabled={selected === null || corners.length <= 3}>
          <TrashIcon />
          Remove corner{selected !== null ? ` ${selected + 1}` : ''}
        </button>
        <button type="button" className="button is-small" onClick={() => selected !== null && d().setRoadEdge(selected)} disabled={selected === null || selected === roadEdge}>
          Road edge from here
        </button>
      </div>
      <div className="deed-area">
        <NumberField label="Area on the deed" value={area} min={1} max={100000} step={1} decimals={1} unit="sq m" required onChange={(v) => d().setArea(v)} hint={read ? `Read as ${read.rai} rai ${read.ngan} ngan ${formatOneDp(read.wah)} sq wah (${formatOneDp(read.sqm)} sq m). Check it against the deed.` : 'No area was read. Type it from the deed.'} />
        {area !== null ? <p className="field-hint num">{formatRaiNganWah(area)}</p> : null}
      </div>
      {notes.length || problem ? (
        <ul className="notes" aria-label="Check these">
          {problem ? (
            <li className="is-fail">
              <AlertIcon />
              <span>{blocked}</span>
            </li>
          ) : null}
          {notes.map((t) => (
            <li key={t}>
              <AlertIcon />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="actions deed-actions">
        <button type="button" className="button is-primary" onClick={() => d().place()} disabled={blocked !== null} title={blocked ?? undefined}>
          Place on the map
        </button>
        <button type="button" className="button" onClick={() => d().close()}>
          Cancel
        </button>
      </div>
      {blocked && !problem ? <p className="field-hint">{blocked}</p> : null}
      </div>
    </Modal>
  );
}

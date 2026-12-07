// The plot's edges, one row each: colour mark, length, what it faces, and for road edges the road and the
// width in use. Auto-detected kinds carry a quiet "auto"; waterway edges ask for the waterway's width.

import { useEffect, useRef } from 'react';
import type { EdgeKind } from '../types';
import type { EdgeDetail } from '../data/resolve';
import { formatOneDp } from '../data/units';
import { useCaseStore } from '../state/store';
import { NumberField } from './controls/NumberField';
import { ChevronIcon } from './icons';
import { EDGE_PROBLEMS, WATER_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';
import { nearestText, roadTitle } from './roadTitle';
import { useEdgeDetails } from './useEdgeDetails';

const KIND_TEXT: Record<EdgeDetail['kind'], string> = { road: 'Public road', neighbour: 'Neighbour', waterway: 'Waterway' };
function EdgeRow({ d, index, selected }: { d: EdgeDetail; index: number; selected: boolean }) {
  const edge = useCaseStore((s) => s.inputs.edges[d.cornerId]);
  const s = useCaseStore.getState;
  const row = useRef<HTMLLIElement>(null);
  const value: EdgeKind = edge?.touched ? edge.kind : 'auto';

  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [selected]);

  const label = `Edge ${index + 1} faces`;
  return (
    <li ref={row} className={`edge-row${selected ? ' is-selected' : ''}`} data-kind={d.kind} onFocusCapture={() => s().selectEdge(d.cornerId)} onPointerDown={() => s().selectEdge(d.cornerId)}>
      <div className="edge-head">
        <span className="edge-swatch" aria-hidden="true" />
        <span className="edge-name">Edge {index + 1}</span>
        <span className="edge-length num">{formatOneDp(d.length)} m</span>
        <span className="select">
          <select aria-label={label} value={value} onChange={(e) => s().setEdgeKind(d.cornerId, e.target.value as EdgeKind)}>
            <option value="auto">{KIND_TEXT[d.auto ? d.kind : 'neighbour']}, {d.nearestGap != null ? 'nearest' : 'auto'}</option>
            <option value="road">{KIND_TEXT.road}</option>
            <option value="neighbour">{KIND_TEXT.neighbour}</option>
            <option value="waterway">{KIND_TEXT.waterway}</option>
          </select>
          <ChevronIcon />
        </span>
      </div>
      {d.kind === 'road' ? (
        <p className="edge-road num">
          {roadTitle(d)}
          {d.width !== null ? <span className="nowrap">, {formatOneDp(d.width)} m{d.widthSource === 'user' ? ', typed' : ''}</span> : <span className="nowrap">, width needed</span>}
        </p>
      ) : null}
      {d.kind === 'road' && d.nearestGap != null ? <p className="edge-nearest">{nearestText(d.nearestGap)} Change it if this is wrong.</p> : null}
      {d.kind === 'waterway' ? (
        <NumberField label="Waterway width" value={d.width} min={1} max={200} step={0.5} decimals={1} unit="m" required onChange={(w) => s().setWaterWidth(d.cornerId, w)} />
      ) : null}
      <ProblemNote codes={WATER_PROBLEMS} edges={[index]} />
    </li>
  );
}

export function EdgesSection() {
  const details = useEdgeDetails();
  const selected = useCaseStore((s) => s.selectedEdge);
  if (!details.length) return null;
  return (
    <section className="section" aria-labelledby="edges-heading">
      <div className="section-head">
        <h2 id="edges-heading" className="section-title">Edges</h2>
      </div>
      <ProblemNote codes={EDGE_PROBLEMS} />
      <ol className="edge-list">
        {details.map((d, i) => (
          <EdgeRow key={d.cornerId} d={d} index={i} selected={selected === d.cornerId} />
        ))}
      </ol>
    </section>
  );
}

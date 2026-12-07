// The plot's edges: length, and whether each faces a road, a neighbour or a waterway.

import { useEffect, useRef } from 'react';
import type { EdgeKind } from '../types';
import type { EdgeDetail } from '../data/resolve';
import { formatOneDp } from '../data/units';
import { useCaseStore } from '../state/store';
import { NumberField } from './controls/NumberField';
import { Segmented } from './controls/Segmented';
import { AlertIcon } from './icons';
import { WATER_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';
import { roadTitle } from './roadTitle';
import { useEdgeDetails } from './useEdgeDetails';

const KIND_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'road', label: 'Road' },
  { value: 'neighbour', label: 'Neighbour' },
  { value: 'waterway', label: 'Water' },
] as const;

const KIND_WORD: Record<EdgeDetail['kind'], string> = { road: 'road', neighbour: 'neighbour', waterway: 'waterway' };

function autoNote(d: EdgeDetail): string {
  if (d.kind === 'road') return `Auto: road, ${roadTitle(d)}`;
  return 'Auto: neighbour, no road runs along this edge';
}

function EdgeRow({ d, index, selected }: { d: EdgeDetail; index: number; selected: boolean }) {
  const edge = useCaseStore((s) => s.inputs.edges[d.cornerId]);
  const s = useCaseStore.getState;
  const row = useRef<HTMLLIElement>(null);
  const value: EdgeKind = edge?.touched ? edge.kind : 'auto';

  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [selected]);

  return (
    <li ref={row} className={`edge-row${selected ? ' is-selected' : ''}`} data-kind={d.kind} onFocusCapture={() => s().selectEdge(d.cornerId)} onPointerDown={() => s().selectEdge(d.cornerId)}>
      <div className="edge-head">
        <span className="edge-swatch" aria-hidden="true" />
        <span className="edge-name">Edge {index + 1}</span>
        <span className="edge-length num">{formatOneDp(d.length)} m</span>
      </div>
      <Segmented
        legend={`Edge ${index + 1} faces`}
        quietLegend
        value={value}
        options={KIND_OPTIONS}
        onChange={(k) => s().setEdgeKind(d.cornerId, k)}
        hint={d.auto ? autoNote(d) : d.kind === 'road' ? roadTitle(d) : `Set by hand: ${KIND_WORD[d.kind]}`}
      />
      {d.kind === 'waterway' ? (
        <NumberField
          label="Waterway width"
          value={d.width}
          min={1}
          max={200}
          step={0.5}
          decimals={1}
          unit="m"
          required
          onChange={(w) => s().setWaterWidth(d.cornerId, w)}
        />
      ) : null}
      <ProblemNote codes={WATER_PROBLEMS} edges={[index]} />
    </li>
  );
}

export function EdgesSection() {
  const details = useEdgeDetails();
  const selected = useCaseStore((s) => s.selectedEdge);
  if (!details.length) return null;
  const noRoad = !details.some((d) => d.kind === 'road');
  return (
    <section className="section" aria-labelledby="edges-heading">
      <div className="section-head">
        <h2 id="edges-heading" className="section-title">Edges</h2>
      </div>
      <p className="field-hint">A private road counts as a neighbour: set its edge to Neighbour.</p>
      {noRoad ? (
        <p className="message is-fail" role="alert">
          <AlertIcon />
          <span>This plot has no edge on a public road. Pick the edge that faces the road. Back plots follow a different rule that this tool does not cover.</span>
        </p>
      ) : null}
      <ol className="edge-list">
        {details.map((d, i) => (
          <EdgeRow key={d.cornerId} d={d} index={i} selected={selected === d.cornerId} />
        ))}
      </ol>
    </section>
  );
}

// The results region. Later slices put the rules list and the designs in `children`; until then it
// says what will appear, and shows no figures.

import type { ReactNode } from 'react';
import { useCaseStore } from '../state/store';

const FAMILIES = [
  { key: 'setback', label: 'Setbacks' },
  { key: 'height', label: 'Height slope' },
  { key: 'area', label: 'Floor area' },
  { key: 'open', label: 'Open space' },
] as const;

/** The key to the four rule colours, the same on the map and in the rules list. */
export function RuleLegend() {
  return (
    <ul className="legend" aria-label="Rule colours">
      {FAMILIES.map((f) => (
        <li key={f.key} className="legend-item" data-rule={f.key}>
          <span className="legend-swatch" aria-hidden="true" />
          {f.label}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  /** The rules list, allowed space summary and designs, once the rules engine provides them. */
  children?: ReactNode;
}

export function ResultsPanel({ children }: Props) {
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  return (
    <section className="section results" aria-labelledby="results-heading">
      <div className="section-head">
        <h2 id="results-heading" className="section-title">Rules and designs</h2>
      </div>
      <RuleLegend />
      {children ?? (
        <p className="empty">
          {closed
            ? 'The rules that apply, the space a building may fill and the designs that fit will be listed here. The rules engine is not connected in this build yet.'
            : 'Draw a plot to see the rules that apply, the space a building may fill and the designs that fit.'}
        </p>
      )}
    </section>
  );
}

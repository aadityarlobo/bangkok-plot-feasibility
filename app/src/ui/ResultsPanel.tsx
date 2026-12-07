// The results: notes, the designs with their checklists and floor tables, the allowed space, the rules
// with their sources, and sharing. The headline strip sits above this (see Headline.tsx). While the
// input is invalid or an answer is pending, the last valid result stays, greyed.

import type { SiteBundle } from '../data/load';
import { useResultsStore } from '../state/results';
import { useCaseStore } from '../state/store';
import { DesignsSection } from './DesignsSection';
import { EnvelopeSection } from './EnvelopeSection';
import { NotesSection } from './NotesSection';
import { RulesSection } from './RulesSection';
import { ShareSection } from './ShareSection';

export function ResultsPanel({ bundle }: { bundle: SiteBundle | null }) {
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const hasResult = useResultsStore((s) => s.result !== null);
  const stale = useResultsStore((s) => s.stale);
  const problems = useResultsStore((s) => s.problems);
  if (!closed) {
    return (
      <section className="section results" aria-label="Rules and designs">
        <p className="empty">Draw a plot to see the rules that apply, the space a building may fill and the designs that fit.</p>
      </section>
    );
  }
  if (!hasResult) {
    return (
      <section className="section results" aria-label="Rules and designs">
        <p className="empty">{problems.length ? 'Fix the input marked in red to see the results.' : 'Working out the rules for this plot.'}</p>
      </section>
    );
  }
  return (
    <div className={`results${stale ? ' is-stale' : ''}`} aria-busy={stale}>
      <NotesSection bundle={bundle} />
      <DesignsSection />
      <EnvelopeSection />
      <RulesSection />
      <ShareSection meta={bundle?.meta ?? null} />
    </div>
  );
}

// The results, in the order they are read: notes, the designs, what the map shows, the checklist, the floor
// table, the rules for the design's track, compare and push, and sharing. The headline strip sits above this
// (Headline.tsx). While the input is invalid or an answer is pending, the last settled result stays, greyed.

import type { SiteBundle } from '../data/load';
import { useResultsStore } from '../state/results';
import { ChecklistSection, CompareAndPush, DesignsSection, FloorsSection } from './DesignsSection';
import { NotesSection } from './NotesSection';
import { RuleFocus } from './RuleFocus';
import { RulesSection } from './RulesSection';
import { ShareSection } from './ShareSection';

export function ResultsPanel({ bundle, chips = true }: { bundle: SiteBundle | null; chips?: boolean }) {
  const hasResult = useResultsStore((s) => s.result !== null);
  const stale = useResultsStore((s) => s.stale);
  if (!hasResult) return null;
  return (
    <div className={`results${stale ? ' is-stale' : ''}`} aria-busy={stale}>
      <NotesSection bundle={bundle} />
      <DesignsSection />
      <RuleFocus chips={chips} />
      <ChecklistSection />
      <FloorsSection />
      <RulesSection />
      <CompareAndPush />
      <ShareSection meta={bundle?.meta ?? null} />
    </div>
  );
}

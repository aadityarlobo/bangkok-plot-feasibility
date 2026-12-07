// Notes about a valid result, in short lines under the headline: the engine's own, and the ones only the
// screen can make because it holds the roads and buildings (overlaps, Sukhumvit frontage). Notes, not errors.

import type { SiteBundle } from '../data/load';
import { useResultsStore } from '../state/results';
import { InfoIcon } from './icons';
import { useSiteNotes } from './useSiteNotes';
import { noteTexts } from './view/model';

export function NotesSection({ bundle }: { bundle: SiteBundle | null }) {
  const result = useResultsStore((s) => s.result);
  const site = useSiteNotes(bundle);
  const all = [...site.map((n) => n.message), ...(result ? noteTexts(result) : [])];
  if (!all.length) return null;
  return (
    <ul className="notes" aria-label="Notes">
      {all.map((m) => (
        <li key={m}>
          <InfoIcon />
          <span>{m}</span>
        </li>
      ))}
    </ul>
  );
}

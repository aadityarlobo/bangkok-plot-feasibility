// Notes about a valid result: the engine's own, and the ones only the screen can make because it holds
// the roads and buildings (overlaps, Sukhumvit frontage). Notes, not errors.

import type { SiteBundle } from '../data/load';
import { useResultsStore } from '../state/results';
import { InfoIcon } from './icons';
import { useSiteNotes } from './useSiteNotes';

export function NotesSection({ bundle }: { bundle: SiteBundle | null }) {
  const notes = useResultsStore((s) => s.result?.notes ?? null);
  const site = useSiteNotes(bundle);
  const all = [...site.map((n) => n.message), ...(notes ?? []).map((n) => n.message)];
  if (!all.length) return null;
  return (
    <section className="section is-tight" aria-label="Notes">
      <ul className="notes">
        {all.map((m) => (
          <li key={m} className="message is-info">
            <InfoIcon />
            <span>{m}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

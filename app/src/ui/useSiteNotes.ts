// The site notes (siteNotes.ts) for the plot on screen.

import { useMemo, useState } from 'react';
import type { SiteBundle } from '../data/load';
import { plotBuildings } from '../scene/ghosts';
import { useCaseStore } from '../state/store';
import { siteNotes, type SiteNote } from './siteNotes';

/** Site notes for the plot on screen, recomputed when a drag ends rather than on every frame. */
export function useSiteNotes(bundle: SiteBundle | null): SiteNote[] {
  const plot = useCaseStore((s) => s.inputs.plot);
  const dragging = useCaseStore((s) => s.dragging);
  const [settled, setSettled] = useState(plot);
  if (!dragging && plot !== settled) setSettled(plot);
  return useMemo(() => {
    if (!bundle || settled.length < 3) return [];
    const ring = settled.map((c) => c.at);
    const on = plotBuildings(bundle.site, ring);
    return siteNotes({ plot: ring, buildingCount: on.cleared.length, crossingCleared: on.crossingCleared.length, crossing: on.kept, roadAreas: bundle.roadAreas, roads: bundle.site.roads });
  }, [bundle, settled]);
}

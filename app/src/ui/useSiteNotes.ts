// The site notes (siteNotes.ts) for the plot on screen.

import { useMemo, useState } from 'react';
import type { SiteBundle } from '../data/load';
import { buildingsOnPlot, crossingBuildings } from '../scene/ghosts';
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
    const cleared = buildingsOnPlot(bundle.site, ring);
    return siteNotes({ plot: ring, buildingCount: cleared.length, crossing: crossingBuildings(bundle.site, ring, cleared), roadAreas: bundle.roadAreas, roads: bundle.site.roads });
  }, [bundle, settled]);
}

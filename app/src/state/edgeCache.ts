// The plot's resolved edges, worked out once per inputs object. The inputs are replaced, never changed in
// place, so the map, the panels, the store and the link writer all share one resolveEdges per change
// (during a corner drag that is once per frame instead of four or five times).

import type { CaseInputs, SiteData } from '../types';
import { resolveEdges, type EdgeDetail } from '../data/resolve';

const cache = new WeakMap<CaseInputs, { site: SiteData; edges: EdgeDetail[] }>();

export function edgesFor(inputs: CaseInputs, site: SiteData): EdgeDetail[] {
  const hit = cache.get(inputs);
  if (hit && hit.site === site) return hit.edges;
  const edges = resolveEdges(inputs, site);
  cache.set(inputs, { site, edges });
  return edges;
}

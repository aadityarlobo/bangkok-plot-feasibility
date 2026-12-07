// The choices in an edge's menu, each named for what it would really do on this plot. The automatic
// choice is worked out with the edge left untouched, so it names the kind the auto rule would give even
// while the edge is set by hand (it used to say "Neighbour, auto" for every hand-set edge, so picking it
// on a road edge seemed to jump back to "Public road").

import type { CaseInputs, EdgeKind, SiteData } from '../types';
import { resolveEdges, UNTOUCHED, type EdgeDetail } from '../data/resolve';
import type { MenuOption } from './controls/Menu';
import { roadTitle } from './roadTitle';

export const KIND_TEXT: Record<EdgeDetail['kind'], string> = { road: 'Public road', neighbour: 'Neighbour', waterway: 'Waterway' };

/** "Public road, auto", "Neighbour, auto" or "Public road, nearest": the automatic choice as one short name. */
export function autoText(d: Pick<EdgeDetail, 'kind' | 'nearestGap'>): string {
  return `${KIND_TEXT[d.kind]}, ${d.nearestGap != null ? 'nearest' : 'auto'}`;
}

/** The words on an edge's button: the automatic name when the edge is automatic, else the kind set by hand. */
export function edgeButtonText(d: EdgeDetail): string {
  return d.auto ? autoText(d) : KIND_TEXT[d.kind];
}

function withEdge(inputs: CaseInputs, site: SiteData, cornerId: string, edge: CaseInputs['edges'][string]): EdgeDetail | undefined {
  const i = inputs.plot.findIndex((c) => c.id === cornerId);
  if (i < 0) return undefined;
  return resolveEdges({ ...inputs, edges: { ...inputs.edges, [cornerId]: edge } }, site)[i];
}

export function edgeOptions(inputs: CaseInputs, site: SiteData, cornerId: string): MenuOption<EdgeKind>[] {
  const auto = withEdge(inputs, site, cornerId, UNTOUCHED);
  const road = withEdge(inputs, site, cornerId, { kind: 'road', touched: true });
  let autoHint = 'Automatic: no road found beside this edge.';
  if (auto?.kind === 'road') {
    const gap = auto.nearestGap != null ? Math.max(1, Math.round(auto.nearestGap)) : null;
    autoHint = gap !== null ? `Automatic: no road beside the plot, so the nearest, ${roadTitle(auto)}, ${gap} m away.` : `Automatic: uses ${roadTitle(auto)}, found beside this edge.`;
  }
  return [
    { value: 'auto', label: auto ? autoText(auto) : 'Automatic', hint: autoHint },
    { value: 'road', label: KIND_TEXT.road, hint: road?.road ? `Faces ${roadTitle(road)}.` : 'No road in the city data here; you type its width.' },
    { value: 'neighbour', label: KIND_TEXT.neighbour, hint: 'Another plot or building on this side.' },
    { value: 'waterway', label: KIND_TEXT.waterway, hint: 'A canal or khlong; you type its width.' },
  ];
}

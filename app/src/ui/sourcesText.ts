// The words and lists behind the Sources panel and the summary's credits.

import type { SiteMeta } from '../data/parse';
import { formatWhole } from '../data/units';
import { RULES } from '../rules';
import type { RuleEntry } from '../rules';
import { isVerified } from './view/model';

export const DATA_CREDIT = 'Bangkok Metropolitan Administration, Department of City Planning and Urban Development';
export const LICENCE_NOTE =
  'The city publishes no licence for its map data. The app ships building outlines, heights, road names and widths only, credits the department, and keeps the script that fetched them. A real product would ask the department for permission in writing.';
export const MAP_CREDIT = 'Base map: OpenFreeMap, OpenMapTiles, © OpenStreetMap contributors.';

export const dateText = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }) : 'an unknown date';

export const FILE_TEXT: Record<string, { what: string; gaps: (m: SiteMeta) => string }> = {
  'zone.json': { what: 'Zone ย.10-4 outline, with its floor area and open space ratios', gaps: () => 'The plan in force (2013). The draft fourth revision is not included.' },
  'neighbours.json': { what: 'Neighbouring zones, used to name the zone a refused plot falls in', gaps: () => 'Only zones within 300 m.' },
  'buildings.json': {
    what: 'Building outlines with surveyed heights, drawn in 3D',
    gaps: (m) =>
      `${m.buildingsWithoutHeight !== null && m.buildings !== null ? `${formatWhole(m.buildingsWithoutHeight)} of ${formatWhole(m.buildings)} have no height and are drawn 6 m tall in a warmer tone. ` : ''}Heights are the survey's; they were not checked against published heights.`,
  },
  'roads.json': {
    what: 'Road centrelines with names and legal widths, used to pre-fill the road width',
    gaps: (m) =>
      `${m.roadsRegister !== null && m.roadsRegisterWithWidth !== null ? `${formatWhole(m.roadsRegisterWithWidth)} of ${formatWhole(m.roadsRegister)} register roads have a legal width; ` : ''}${m.roadsBasemapOnly !== null ? `${formatWhole(m.roadsBasemapOnly)} base-map roads have none. ` : ''}The register gives one width per named segment, not a width measured at the plot.`,
  },
  'road_areas.json': { what: 'Road surface outlines, drawn on the ground and used for the overlap note', gaps: () => 'Their use codes are undocumented.' },
  'stations.json': { what: 'Rail station points, for the office station rule', gaps: () => 'A 2021 survey: lines opened later are missing. Points, not platform edges.' },
};

/** Each legal document once, with its link and the clauses the rule table cites. */
export function legalDocuments(): { document: string; url: string; clauses: string[]; unverified: number }[] {
  const out = new Map<string, { document: string; url: string; clauses: string[]; unverified: number }>();
  for (const r of Object.values(RULES) as RuleEntry[]) {
    const key = `${r.source.document}|${r.source.url}`;
    const e = out.get(key) ?? { document: r.source.document, url: r.source.url, clauses: [], unverified: 0 };
    if (!e.clauses.includes(r.source.clause)) e.clauses.push(r.source.clause);
    if (!isVerified(r.verification)) e.unverified += 1;
    out.set(key, e);
  }
  return [...out.values()];
}

/** The service path after /services/, which names the layer group. */
export const servicePath = (url: string): string => url.split('/services/')[1] ?? url;

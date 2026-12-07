// The link that reopens a case, and the sentence every summary carries.

import type { SiteMeta } from '../data/parse';
import { resolveEdges } from '../data/resolve';
import { encodeCase } from '../state/urlHash';
import { useCaseStore } from '../state/store';

export const FEASIBILITY_SENTENCE = 'This is a feasibility study, not a permit check.';

/** The link for the case on screen, built now rather than read from the address bar (which updates after a pause). */
export function caseLink(meta: SiteMeta | null): string | null {
  const { inputs, site } = useCaseStore.getState();
  if (!site) return null;
  const version = meta?.fetchedAt ? meta.fetchedAt.slice(0, 10) : 'unknown';
  const { origin, pathname, search } = window.location;
  return `${origin}${pathname}${search}#${encodeCase(inputs, resolveEdges(inputs, site), version)}`;
}

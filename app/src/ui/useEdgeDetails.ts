// The plot's edges after auto-detection and road lookup, recomputed when the inputs change.

import { useMemo } from 'react';
import { resolveEdges, type EdgeDetail } from '../data/resolve';
import { useCaseStore } from '../state/store';

export function useEdgeDetails(): EdgeDetail[] {
  const inputs = useCaseStore((s) => s.inputs);
  const site = useCaseStore((s) => s.site);
  return useMemo(() => (site ? resolveEdges(inputs, site) : []), [inputs, site]);
}

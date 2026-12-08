// The plot's edges after auto-detection and road lookup, recomputed when the inputs change.

import { useMemo } from 'react';
import type { EdgeDetail } from '../data/resolve';
import { edgesFor } from '../state/edgeCache';
import { useCaseStore } from '../state/store';

export function useEdgeDetails(): EdgeDetail[] {
  const inputs = useCaseStore((s) => s.inputs);
  const site = useCaseStore((s) => s.site);
  return useMemo(() => (site ? edgesFor(inputs, site) : []), [inputs, site]);
}

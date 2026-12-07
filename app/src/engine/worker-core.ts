// The worker's message handling, kept free of worker globals so it can be tested directly.

import type { EngineSite } from '../types';
import type { evaluate as evaluateFn } from './evaluate';
import type { pushDesign as pushFn } from './push';
import type { WorkerRequest, WorkerResponse } from './protocol';

export function handleRequest(
  req: WorkerRequest,
  site: EngineSite | null,
  evaluate: typeof evaluateFn,
  pushDesign: typeof pushFn,
): { site: EngineSite | null; response: WorkerResponse | null } {
  if (req.kind === 'site') return { site: req.site, response: null };
  const t0 = performance.now();
  try {
    if (req.kind === 'evaluate') {
      if (!site) return { site, response: { kind: 'error', id: req.id, message: 'Site data not loaded yet.' } };
      const result = evaluate(req.input, site);
      return { site, response: { kind: 'evaluate', id: req.id, result, ms: performance.now() - t0 } };
    }
    const design = pushDesign(req.result, req.designId, req.push);
    return { site, response: { kind: 'push', id: req.id, design, ms: performance.now() - t0 } };
  } catch (e) {
    return { site, response: { kind: 'error', id: req.id, message: e instanceof Error ? e.message : 'Engine error' } };
  }
}

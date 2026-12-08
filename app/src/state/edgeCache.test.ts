// Finding 4: a corner drag resolves the plot's edges once per change, however many parts of the screen ask.

import { describe, expect, it, vi } from 'vitest';
import type { CaseInputs, SiteData } from '../types';

vi.mock('../data/resolve', () => ({ resolveEdges: vi.fn(() => []) }));
const { resolveEdges } = await import('../data/resolve');
const { edgesFor } = await import('./edgeCache');

describe('edgesFor', () => {
  it('works the edges out once per inputs object and site', () => {
    const site = {} as SiteData;
    const a = { plot: [] } as unknown as CaseInputs;
    const first = edgesFor(a, site);
    expect(edgesFor(a, site)).toBe(first);
    expect(resolveEdges).toHaveBeenCalledTimes(1);
    // A new inputs object (the next frame of a drag) is worked out afresh.
    edgesFor({ ...a }, site);
    expect(resolveEdges).toHaveBeenCalledTimes(2);
    // So is the same inputs on other site data.
    edgesFor(a, {} as SiteData);
    expect(resolveEdges).toHaveBeenCalledTimes(3);
  });
});

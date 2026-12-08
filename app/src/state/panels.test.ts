import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('folded panels', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) });
    vi.resetModules();
  });
  it('are remembered for the next visit', async () => {
    const first = (await import('./panels')).usePanels;
    expect(first.getState().leftFolded).toBe(false);
    first.getState().setFolded('left', true);
    vi.resetModules();
    const next = (await import('./panels')).usePanels;
    expect(next.getState()).toMatchObject({ leftFolded: true, rightFolded: false });
  });
});

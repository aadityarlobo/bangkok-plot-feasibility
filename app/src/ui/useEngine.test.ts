import { describe, expect, it } from 'vitest';
import { DRAG_PACE_MS, paceWait } from './useEngine';

describe('paceWait', () => {
  it('lets every request go at once when no drag is on', () => {
    expect(paceWait(false, 1000, 999)).toBe(0);
  });

  it('spaces requests during a drag by DRAG_PACE_MS', () => {
    expect(paceWait(true, 1000, 960)).toBe(DRAG_PACE_MS - 40);
    expect(paceWait(true, 1000, 1000 - DRAG_PACE_MS)).toBe(0);
    expect(paceWait(true, 1000, -Infinity)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { cssEase } from './ease';

describe("the map's theme fade follows CSS ease", () => {
  it('starts at 0, ends at 1 and matches the browser curve in between', () => {
    expect(cssEase(0)).toBe(0);
    expect(cssEase(1)).toBe(1);
    // cubic-bezier(0.25, 0.1, 0.25, 1) at half time is about 0.8024 of the way.
    expect(cssEase(0.5)).toBeCloseTo(0.8024, 3);
    expect(cssEase(0.25)).toBeCloseTo(0.4085, 3);
  });
  it('never goes back', () => {
    let last = 0;
    for (let x = 0.01; x <= 1; x += 0.01) {
      const v = cssEase(x);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
});

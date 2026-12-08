// CSS's `ease` timing curve, cubic-bezier(0.25, 0.1, 0.25, 1), so the map's colours change on the same curve
// as the panels' CSS transitions during a theme change.

const X1 = 0.25;
const Y1 = 0.1;
const X2 = 0.25;
const Y2 = 1;

const bez = (t: number, a: number, b: number): number => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
const slope = (t: number, a: number, b: number): number => 3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;

/** Progress on the `ease` curve at time share `x` (0 to 1). */
export function cssEase(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Newton steps for the curve's t at x, then bisection if the slope is too flat.
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = bez(t, X1, X2) - x;
    if (Math.abs(err) < 1e-7) return bez(t, Y1, Y2);
    const d = slope(t, X1, X2);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 40; i++) {
    const v = bez(t, X1, X2);
    if (Math.abs(v - x) < 1e-7) break;
    if (v < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return bez(t, Y1, Y2);
}

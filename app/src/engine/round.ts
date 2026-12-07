// Display rounding (SPEC 8 and 15.H). Checks run on these values.

const EPS = 1e-7;

/** Areas to the nearest whole sq m. */
export const areaR = (x: number): number => Math.round(x);
/** A minimum requirement, rounded up to a whole sq m so the shown figure never asks for less than the law. */
export const areaUp = (x: number): number => Math.ceil(x - EPS);
/** A cap, rounded down to a whole sq m. */
export const areaDown = (x: number): number => Math.floor(x + EPS);
/** Heights to 0.1 m. */
export const h1 = (x: number): number => Math.round(x * 10) / 10;
/** Lengths and setbacks to 2 decimals. */
export const r2 = (x: number): number => Math.round(x * 100) / 100;
/** The plot area as shown, to 0.1 sq m. */
export const plotAreaShown = (x: number): number => Math.round(x * 10) / 10;
/**
 * A floor area ratio as shown: shown floor area over shown plot area, rounded down to 2 decimals, so it never
 * shows above the limit and anyone dividing the two shown numbers gets the same figure.
 */
export const ratioShown = (floorArea: number, plotAreaDisp: number): number => (plotAreaDisp > 0 ? Math.floor((floorArea / plotAreaDisp) * 100 + EPS) / 100 : 0);

/** Fixed decimals with thousands separators, e.g. 12,787 or 1,598.40 (toLocaleString is slow in a hot loop). */
function fixed(x: number, decimals: number): string {
  const neg = x < 0;
  const [int, frac] = Math.abs(x).toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg && Number(`${int}.${frac ?? '0'}`) !== 0 ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

export const fmtInt = (x: number): string => fixed(x, 0);
export const fmtArea = (x: number): string => `${fmtInt(x)} sq m`;
export const fmt1 = (x: number): string => fixed(x, 1);
export const fmt2 = (x: number): string => fixed(x, 2);
export const fmtM1 = (x: number): string => `${fmt1(x)} m`;
export const fmtM2 = (x: number): string => `${fmt2(x)} m`;
/** Percent without trailing zeros, e.g. 4, 30, 12.5. */
export const fmtPct = (share: number): string => `${Math.round(share * 10000) / 100}%`;

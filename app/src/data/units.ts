// Thai land units and number formatting (SPEC 8).
// 1 rai = 1,600 sq m, 1 ngan = 400 sq m, 1 square wah = 4 sq m.

export interface RaiNganWah {
  rai: number;
  ngan: number;
  /** Square wah, to one decimal. */
  wah: number;
}

export function toRaiNganWah(sqm: number): RaiNganWah {
  // Work in tenths of a square wah so rounding never shows 100.0 wah.
  const tenths = Math.round((Math.max(0, sqm) / 4) * 10);
  const rai = Math.floor(tenths / 4000);
  const ngan = Math.floor((tenths - rai * 4000) / 1000);
  const wah = (tenths - rai * 4000 - ngan * 1000) / 10;
  return { rai, ngan, wah };
}

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const oneDp = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Whole number with thousands separators. */
export function formatWhole(n: number): string {
  return whole.format(Math.round(n));
}

/** Number to one decimal place with thousands separators. */
export function formatOneDp(n: number): string {
  return oneDp.format(n);
}

export function formatRaiNganWah(sqm: number): string {
  const { rai, ngan, wah } = toRaiNganWah(sqm);
  return `${rai} rai ${ngan} ngan ${formatOneDp(wah)} sq wah`;
}

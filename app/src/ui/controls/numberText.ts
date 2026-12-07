// What a number field shows and accepts. A field always shows the value in use, to at most two
// decimals, and accepts only a plain decimal number with at most two decimals: no hexadecimal, no
// exponent, no thousands separators, no sign.

export const MAX_DECIMALS = 2;

/** The value as the field shows it: at least `decimals` places, more (up to two) when the value has them. */
export function formatFieldValue(value: number | null, decimals: number): string {
  if (value === null) return '';
  const short = value.toFixed(decimals);
  if (Number(short) === value || decimals >= MAX_DECIMALS) return short;
  const long = value.toFixed(MAX_DECIMALS);
  return Number(long) === Number(short) ? short : long.replace(/0$/, '');
}

export type ParsedField = { kind: 'empty' } | { kind: 'ok'; value: number } | { kind: 'bad'; reason: string };

const PLAIN = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Reads what was typed. A trailing point while typing ("12.") reads as the whole number. */
export function parseFieldText(text: string): ParsedField {
  const t = text.trim();
  if (t === '') return { kind: 'empty' };
  if (!PLAIN.test(t)) return { kind: 'bad', reason: 'Enter a plain number, such as 12.5.' };
  const dot = t.indexOf('.');
  if (dot >= 0 && t.length - dot - 1 > MAX_DECIMALS) return { kind: 'bad', reason: 'Use at most two decimals.' };
  return { kind: 'ok', value: Number(t) };
}

/** One step up or down from a value, kept in range and rounded to two decimals. */
export function stepValue(base: number, dir: 1 | -1, step: number, min: number, max: number): number {
  const next = Math.round((base + dir * step) / step) * step;
  return Math.min(max, Math.max(min, Number(next.toFixed(MAX_DECIMALS))));
}

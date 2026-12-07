// Typed numbers (break-test defect 12 and the input-limit fix): only plain decimals are numbers. Number()
// also reads "0x3", "1e9", "Infinity" and "" (as 0), which a person typing a width never means.

const DECIMAL = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;

/** A plain non-negative decimal ("12", "12.5", ".5", "12."), or null for anything else. */
export function parseDecimal(text: string): number | null {
  if (!DECIMAL.test(text)) return null;
  const x = Number(text.trim());
  return Number.isFinite(x) ? x : null;
}

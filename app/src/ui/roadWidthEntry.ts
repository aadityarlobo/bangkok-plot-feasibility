// The width typed into the "no road width" message on the result card: metres, to 0.1 m, within the model's range.

import { MODEL } from '../rules';

export type WidthEntry = { ok: true; width: number } | { ok: false; reason: string };

export function readWidth(text: string): WidthEntry {
  const t = text.trim().replace(',', '.').replace(/\s*m$/i, '');
  const v = Number(t);
  if (!t || !Number.isFinite(v)) return { ok: false, reason: 'Type the width in metres.' };
  const w = Math.round(v * 10) / 10;
  if (w < MODEL.roadWidthMin || w > MODEL.roadWidthMax) return { ok: false, reason: `Between ${MODEL.roadWidthMin} and ${MODEL.roadWidthMax} m.` };
  return { ok: true, width: w };
}

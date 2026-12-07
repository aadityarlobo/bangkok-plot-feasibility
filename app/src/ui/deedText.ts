// The deed comparison line in the Plot section, from the two areas as they are shown (one decimal).

import { formatOneDp } from '../data/units';

const shown = (sqm: number): number => Number(formatOneDp(sqm).replace(/,/g, ''));

/** "Drawn 1,897.6 sq m. Deed 1,900.0 sq m: 2.4 sq m less.", or a match. Uses the numbers as displayed. */
export function deedComparison(area: number, deed: number): { text: string; matches: boolean } {
  const drawn = shown(area);
  const want = shown(deed);
  const diff = Math.abs(Math.round((drawn - want) * 10) / 10);
  if (diff === 0) return { text: 'The drawn plot matches the deed area.', matches: true };
  return { text: `Drawn ${formatOneDp(drawn)} sq m. Deed ${formatOneDp(want)} sq m: ${formatOneDp(diff)} sq m ${drawn < want ? 'less' : 'more'}.`, matches: false };
}

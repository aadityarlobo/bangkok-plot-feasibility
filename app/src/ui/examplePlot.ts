// The example a first-time visitor can load: a five-sided plot of about 1,754 sq m on the west
// side of Sukhumvit Soi 49 (Soi Klang), inside zone ย.10-4. The soi is a 15 m register road. Its west
// side follows the wall of the kept neighbouring building there, so no kept building crosses it
// (moved 8 Dec, DECISIONS 59).

import type { CaseInputs, LngLat } from '../types';
import { cornersFrom } from '../state/plotEdits';

export const EXAMPLE_POINTS: readonly LngLat[] = [
  [100.576956, 13.736441],
  [100.5769168, 13.7368187],
  [100.5765405, 13.7368071],
  [100.576574, 13.73658],
  [100.5766083, 13.7363884],
];

/** A fresh copy of the example case with the given settings kept. */
export function exampleCase(settings: CaseInputs): CaseInputs {
  return { ...settings, plot: cornersFrom(EXAMPLE_POINTS), edges: {}, roadWidths: {}, plannedWidths: {} };
}

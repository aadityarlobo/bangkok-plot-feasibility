// The picture's one unstated assumption about parking, said in words: the engine gives the parking area
// inside the building, not which floors hold it; the 3D view draws it on the lowest floors (parkingLevels).

import type { Design } from '../engine';
import { parkingLevels } from '../scene/resultSolids';

export const PARKING_NOTE = "Parking is drawn on the lowest floors. Where it goes is the architect's choice.";

/** The note, when the shown design has parking counted in the building and the picture draws it; else null. */
export function parkingNote(design: Design | null, countParking: boolean): string | null {
  return countParking && parkingLevels(design).size > 0 ? PARKING_NOTE : null;
}

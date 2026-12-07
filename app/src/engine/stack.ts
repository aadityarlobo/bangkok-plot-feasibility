// Floor slices (SPEC 5 and 15.D.2): slice k is the footprint where the slope allows (k x floor height +
// roof allowance). The piece used is chosen at ground and followed upward; a chosen piece under the
// minimum plate ends the stack.

import { MODEL } from '../rules';
import { slopeCut } from './height';
import type { HeightModel } from './height';
import { mpolyArea, polyArea } from './geom';
import type { MPoly, Poly } from './geom';
import { dropSmall, followPiece, largestPiece } from './morph';

export interface Level {
  level: number;
  base: number;
  top: number;
  /** Every piece at this level: the opened footprint cut by the slope. */
  pieces: MPoly;
  piecesArea: number;
  chosen: Poly;
  chosenArea: number;
}

export interface Stack {
  levels: Level[];
  /** Pieces of the first level that did not make the stack (for attribution), or null. */
  next: { level: number; pieces: MPoly } | null;
}

/**
 * Slices from the opened footprint. Each level is the level below cut by the slope, so slices nest exactly.
 * Interpretation, logged: the footprint is opened once (SPEC 15.E.4) and the slope cut is not re-opened per
 * level, so an oblique cut can leave a corner narrower than 8 m in the drawn envelope. Design plates are
 * built from the opened ground plate cut the same way.
 */
export function buildStack(opened: MPoly, hm: HeightModel, floorHeight: number, roof: number, minPlate: number, maxLevels: number): Stack {
  const levels: Level[] = [];
  let prev: Level | null = null;
  let below = opened;
  const cap = Math.min(maxLevels, MODEL.maxLevels);
  for (let k = 1; k <= cap; k++) {
    const top = k * floorHeight;
    const cut = slopeCut(below, hm, top + roof);
    const unchanged = prev !== null && cut === below;
    const pieces = unchanged || cut === below ? cut : dropSmall(cut);
    const chosen = unchanged && prev ? prev.chosen : prev ? followPiece(pieces, prev.chosen) : largestPiece(pieces);
    const chosenArea = chosen ? polyArea(chosen) : 0;
    if (!chosen || chosenArea < minPlate) return { levels, next: { level: k, pieces } };
    const lv: Level = { level: k, base: top - floorHeight, top, pieces, piecesArea: unchanged && prev ? prev.piecesArea : mpolyArea(pieces), chosen, chosenArea };
    levels.push(lv);
    prev = lv;
    below = pieces;
  }
  return { levels, next: null };
}

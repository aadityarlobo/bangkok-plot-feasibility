import { describe, expect, it } from 'vitest';
import { evaluate } from '../engine';
import type { Design } from '../engine';
import { SITE, makeInput, neighbour, rect, road } from '../engine/__tests__/kit';
import { parkingLevels } from '../scene/resultSolids';
import { PARKING_NOTE, parkingNote } from './parkingNote';

const result = evaluate(makeInput(rect(40, 50), [road(12), neighbour(), neighbour(), neighbour()]), SITE);
const designA = result.designs.find((d) => d.id === 'A') as Design;

describe('parkingNote', () => {
  it('says where the picture puts parking when it draws parking floors', () => {
    expect(parkingLevels(designA).size).toBeGreaterThan(0);
    expect(parkingNote(designA, true)).toBe(PARKING_NOTE);
  });

  it('says nothing when parking is not counted in the building, or no design is shown', () => {
    expect(parkingNote(designA, false)).toBeNull();
    expect(parkingNote(null, true)).toBeNull();
  });

  it('is one plain line without dashes', () => {
    expect(PARKING_NOTE).not.toMatch(/[—–]/);
  });
});

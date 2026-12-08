import { describe, expect, it } from 'vitest';
import { roadAfterInsert, roadAfterRemove } from './deedStore';

describe('road edge through review edits', () => {
  it('moves with an inserted corner, and a split road edge keeps its first half', () => {
    expect(roadAfterInsert(2, 0)).toBe(3);
    expect(roadAfterInsert(2, 2)).toBe(2);
    expect(roadAfterInsert(2, 3)).toBe(2);
    expect(roadAfterInsert(null, 1)).toBeNull();
  });

  it('follows a removed corner: the two edges at it become one', () => {
    // Five corners, road edge 2 (corner 2 to 3).
    expect(roadAfterRemove(2, 3, 5)).toBe(2); // corner 3 goes: edge 2 now runs 2 to (old) 4
    expect(roadAfterRemove(2, 2, 5)).toBe(1); // corner 2 goes: the merged edge runs 1 to 3
    expect(roadAfterRemove(2, 0, 5)).toBe(1);
    expect(roadAfterRemove(4, 0, 5)).toBe(3); // edge 4 (4 to 0) merges with edge 0 into 3 (old 4 to old 1)
    expect(roadAfterRemove(0, 0, 5)).toBe(3);
    expect(roadAfterRemove(1, 4, 5)).toBe(1);
    expect(roadAfterRemove(null, 0, 5)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { XY } from '../data/geo';
import { blocksSight, cameraAt, clearestBearing, frontOf, MARGIN_M, prismOf, targetOf, type V3 } from './occlusion';

const square = (cx: number, cy: number, half: number): XY[] => [
  [cx - half, cy - half],
  [cx + half, cy - half],
  [cx + half, cy + half],
  [cx - half, cy + half],
];

// A 40 m plot at the origin, a 30 m design on it.
const plot = square(0, 0, 20);
const target = targetOf(plot, 30);
const held = targetOf(plot, 30, MARGIN_M);
// Camera to the south, looking north (bearing 0), tilted 55 degrees, 300 m away.
const south = cameraAt([0, 0], 300, 0, 55);

describe('cameraAt', () => {
  it('puts the camera behind the view centre, against the bearing, and above it', () => {
    const [x, y, z] = cameraAt([0, 0], 100, 0, 60);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(-100 * Math.sin(Math.PI / 3), 6);
    expect(z).toBeCloseTo(50, 6);
    const [ex] = cameraAt([0, 0], 100, 90, 60);
    expect(ex).toBeCloseTo(-100 * Math.sin(Math.PI / 3), 6);
  });
});

describe('frontOf', () => {
  it('marks a tall building between the camera and the plot', () => {
    const wall = prismOf(1, square(0, -45, 8), 80);
    expect([...frontOf([wall], south, target)]).toEqual([1]);
  });

  it('keeps buildings behind and beside the plot solid', () => {
    const behind = prismOf(2, square(0, 60, 10), 150);
    const beside = prismOf(3, square(90, 0, 10), 150);
    const ids = frontOf([behind, beside], south, target);
    expect(ids.size).toBe(0);
  });

  it('decides by projection, not distance: a low house near the camera does not reach the sight lines', () => {
    // 120 m in front, 6 m tall: the sight lines pass far above it.
    const low = prismOf(4, square(0, -120, 6), 6);
    expect(frontOf([low], south, target).size).toBe(0);
    // The same footprint at 120 m tall stands in the way.
    const tall = prismOf(5, square(0, -120, 6), 120);
    expect(frontOf([tall], south, target).size).toBe(1);
  });

  it('a low wall right at the plot edge hides the ground edge, so it is see-through', () => {
    const wall = prismOf(6, square(0, -24, 3), 4);
    expect(frontOf([wall], south, target).size).toBe(1);
  });

  it('holds a see-through building a margin longer, so it does not flicker at the threshold', () => {
    // A building whose roof line just grazes the top of the wider target only.
    const id = 7;
    let h = 0;
    // Find the lowest height at which it hides the wider target but not the target itself.
    for (let t = 1; t < 200; t += 0.5) {
      const p = prismOf(id, square(0, -70, 6), t);
      if (frontOf([p], south, held).size && !frontOf([p], south, target).size) {
        h = t;
        break;
      }
    }
    expect(h).toBeGreaterThan(0);
    const grazing = prismOf(id, square(0, -70, 6), h);
    // Not see-through yet: stays solid.
    expect(frontOf([grazing], south, target, held, new Set()).size).toBe(0);
    // Already see-through: stays see-through.
    expect([...frontOf([grazing], south, target, held, new Set([id]))]).toEqual([id]);
  });

  it('ignores a sight line once it is above the roof', () => {
    const p = prismOf(8, square(0, -60, 5), 10);
    const s: V3 = [0, -21, 40];
    expect(blocksSight(p, s, south)).toBe(false);
  });
});

describe('clearestBearing', () => {
  const view = (b: number) => cameraAt([0, 0], 300, b, 55);

  it('turns to the side with fewer and lower buildings in front', () => {
    // Towers to the south; open to the north.
    const towers = [prismOf(1, square(-15, -50, 8), 120), prismOf(2, square(15, -55, 8), 90)];
    expect(clearestBearing([0, 180], towers, target, view)).toBe(180);
    // With four sides, the first clear one after the road side.
    expect(clearestBearing([0, 90, 180, 270], towers, target, view)).toBe(90);
  });

  it('keeps the first (road) side on a tie', () => {
    expect(clearestBearing([0, 90, 180, 270], [], target, view)).toBe(0);
    const ring = [prismOf(1, square(0, -50, 8), 60), prismOf(2, square(0, 50, 8), 60), prismOf(3, square(50, 0, 8), 60), prismOf(4, square(-50, 0, 8), 60)];
    expect(clearestBearing([0, 90, 180, 270], ring, target, view)).toBe(0);
  });

  it('prefers several low houses to one tower', () => {
    const towerSouth = [prismOf(1, square(0, -50, 10), 150)];
    const housesNorth = [prismOf(2, square(-10, 40, 4), 9), prismOf(3, square(10, 40, 4), 9), prismOf(4, square(0, 46, 4), 9)];
    expect(clearestBearing([0, 180], [...towerSouth, ...housesNorth], target, view)).toBe(180);
  });
});

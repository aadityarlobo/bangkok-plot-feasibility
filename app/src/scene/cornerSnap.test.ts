import { describe, expect, it } from 'vitest';
import type { LngLat } from '../types';
import { makeProjection } from '../data/geo';
import type { SnapResult } from '../snap/snap';
import { fourthCorner, handlesSmall, pickDraftSnap, SMALL_PLOT_PX, SNAP_WORDS } from './cornerSnap';

const proj = makeProjection([100.57, 13.73]);
const at = (x: number, y: number): LngLat => proj.toLngLat([x, y]);
const xy = (p: LngLat) => proj.toXY(p).map((v) => Math.round(v * 100) / 100);
// Three corners of a slanted parallelogram, in metres: (0,0), (30,0), (40,20). The fourth is (10,20).
const draft = [at(0, 0), at(30, 0), at(40, 20)];
const mpp = 0.1; // 10 px a metre: the suggestion reaches 3.2 m, the first corner 2.8 m

describe('corner by corner snapping', () => {
  it('suggests the corner that completes the parallelogram', () => {
    expect(xy(fourthCorner(draft) as LngLat)).toEqual([10, 20]);
    expect(fourthCorner(draft.slice(0, 2))).toBeNull();
    expect(fourthCorner([...draft, at(5, 25)])).toBeNull();
  });
  it('pulls the pointer firmly to the suggestion, over a survey snap nearby', () => {
    const survey: SnapResult = { at: at(11, 20), kind: 'right-angle', distance: 0.5, label: 'Right angle' };
    const s = pickDraftSnap(at(12.5, 21), draft, survey, mpp);
    expect(s.kind).toBe('suggest');
    expect(s.label).toBe(SNAP_WORDS.suggest);
    expect(xy(s.at)).toEqual([10, 20]);
  });
  it('falls back to the survey snap, then to a free point, and says which', () => {
    const survey: SnapResult = { at: at(20, 10), kind: 'building-edge', distance: 0.5, label: 'Building edge' };
    expect(pickDraftSnap(at(20.5, 10), draft, survey, mpp)).toMatchObject({ kind: 'snap', label: 'Building edge' });
    expect(pickDraftSnap(at(20.5, 10), draft, null, mpp)).toMatchObject({ kind: 'free', label: SNAP_WORDS.free });
  });
  it('closes on the first corner from a large reach, even with Alt held', () => {
    const s = pickDraftSnap(at(2, 1.5), draft, null, mpp, true);
    expect(s).toMatchObject({ kind: 'close', label: 'Close' });
    expect(pickDraftSnap(at(2, 1.5), draft.slice(0, 2), null, mpp).kind).toBe('free');
  });
});

describe('handle size', () => {
  it('is smaller when the plot is small on screen', () => {
    expect(handlesSmall(80, 120)).toBe(true);
    expect(handlesSmall(80, SMALL_PLOT_PX + 1)).toBe(false);
  });
});

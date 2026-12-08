// Finding 3: with no result, nothing of an earlier result stays on screen.

import { beforeEach, describe, expect, it } from 'vitest';
import type { Design, EngineResult, Problem } from '../engine';
import { useResultsStore } from './results';

const design = (id: string, floorArea: number): Design => ({ id, floorArea, available: true, valid: true, track: 'tower' }) as unknown as Design;
const result = { designs: [design('A', 15000), design('B', 13000)], tracks: null } as unknown as EngineResult;
const noRoad: Problem[] = [{ code: 'no-road-edge', message: 'No edge faces a public road.' } as Problem];

describe('a problem with the inputs', () => {
  beforeEach(() => {
    useResultsStore.getState().clear();
    useResultsStore.getState().applyResult(result, {} as never, true, true);
  });

  it('drops the earlier result once settled: no figures, cards or solids remain', () => {
    useResultsStore.getState().applyProblems(noRoad, false);
    const s = useResultsStore.getState();
    expect(s.result).toBeNull();
    expect(s.committed).toBeNull();
    expect(s.stale).toBe(false);
    expect(s.problems).toEqual(noRoad);
  });

  it('keeps the picked design for when the plot is valid again', () => {
    useResultsStore.getState().selectDesign('B');
    useResultsStore.getState().applyProblems(noRoad, false);
    useResultsStore.getState().applyResult(result, {} as never, true, true);
    expect(useResultsStore.getState().selected).toBe('B');
  });

  it('mid-drag keeps the last settled result, greyed, until the drag ends', () => {
    useResultsStore.getState().applyProblems(noRoad, true);
    expect(useResultsStore.getState()).toMatchObject({ result, stale: true });
    // Released while still invalid.
    useResultsStore.getState().dropResult();
    expect(useResultsStore.getState().result).toBeNull();
  });
});

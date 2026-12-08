import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Design, EngineResult } from '../engine';

const exportDesign = vi.fn((_r: unknown, id: string, format: string) => ({ filename: `design-${id}.${format}`, mime: 'text/plain', text: `${id}-${format}` }));
vi.mock('../export', () => ({ exportDesign }));

const { architectFile, FILE_FORMATS, filesBlocked, localDate } = await import('./architectFiles');
const { useResultsStore } = await import('../state/results');

const design = (id: Design['id'], floorArea: number, available = true): Design => ({ id, name: `Design ${id}`, available, valid: available, floorArea, track: 'tower', checklist: [] }) as unknown as Design;
const result = { designs: [design('A', 15000), design('B', 13000), design('C', 9000), design('D', 8000, false)], tracks: null } as unknown as EngineResult;

describe('files for the architect', () => {
  beforeEach(() => {
    exportDesign.mockClear();
    useResultsStore.setState({ result, selected: 'C', stale: false, pushed: null });
  });

  it('offers IFC, DXF and OBJ, each with a plain line', () => {
    expect(FILE_FORMATS.map((f) => f.label)).toEqual(['IFC', 'DXF', 'OBJ']);
    expect(FILE_FORMATS.every((f) => f.hint.length > 10)).toBe(true);
  });

  it('each button calls the export module with the selected design, today and the page link', () => {
    for (const f of FILE_FORMATS) {
      const file = architectFile(f.format, 'https://example.test/#v=1', new Date(2026, 11, 8, 23, 30));
      expect(file?.text).toBe(`C-${f.format}`);
    }
    expect(exportDesign).toHaveBeenCalledTimes(3);
    expect(exportDesign.mock.calls.map((c) => c.slice(1))).toEqual([
      ['C', 'ifc', { preparedOn: '2026-12-08', link: 'https://example.test/#v=1' }],
      ['C', 'dxf', { preparedOn: '2026-12-08', link: 'https://example.test/#v=1' }],
      ['C', 'obj', { preparedOn: '2026-12-08', link: 'https://example.test/#v=1' }],
    ]);
    expect(exportDesign.mock.calls[0][0]).toBe(result);
  });

  it('is disabled with a plain reason when there is nothing to export', () => {
    expect(filesBlocked({ result: null, selected: null, stale: false })).toBe('Draw a plot first.');
    expect(filesBlocked({ result, selected: 'D', stale: false })).toMatch(/^No design fits/);
    expect(filesBlocked({ result, selected: 'A', stale: true })).toMatch(/^Wait/);
    expect(filesBlocked({ result, selected: 'A', stale: false })).toBeNull();
    useResultsStore.setState({ result: null, selected: null });
    expect(architectFile('ifc', 'x')).toBeNull();
    expect(exportDesign).not.toHaveBeenCalled();
  });

  it('dates the file in the local calendar', () => {
    expect(localDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('a new plot starts on the design with the most floor area', () => {
  it('the default is the largest offered design', async () => {
    const { defaultDesign } = await import('../state/results');
    expect(defaultDesign(result)?.id).toBe('A');
    const reordered = { ...result, designs: [design('A', 9000), design('B', 16000), design('C', 9000)] } as unknown as EngineResult;
    expect(defaultDesign(reordered)?.id).toBe('B');
  });

  it('keeps the pick for the same plot, and drops it for a new one', () => {
    const s = useResultsStore.getState();
    // C picked by hand: a pick the tool made itself would follow the default design.
    useResultsStore.setState({ result, selected: 'C', picked: 'C', compare: 'B', fresh: false });
    s.applyResult(result, {} as never, true);
    expect(useResultsStore.getState().selected).toBe('C');
    useResultsStore.getState().startFresh();
    // An answer for older inputs does not use up the new plot's reset.
    useResultsStore.getState().applyResult(result, {} as never, false);
    expect(useResultsStore.getState().selected).toBe('C');
    useResultsStore.getState().applyResult(result, {} as never, true);
    expect(useResultsStore.getState()).toMatchObject({ selected: 'A', compare: null, fresh: false });
  });
});

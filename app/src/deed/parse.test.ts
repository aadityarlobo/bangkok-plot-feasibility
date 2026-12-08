// The reply parsing in api/_lib/deed/parse.ts, on tool inputs kept from the measured runs
// (research/deed-reading, Opus 5.5 on generated page 1) and on broken ones.
import { describe, expect, it } from 'vitest';
import { parseDrawing, parsePage, parsePdf, pdfPageSizeMm, readArea, toolInput } from '../../../api/_lib/deed/parse';
import fixtures from './__fixtures__/replies.json';

type Input = Record<string, unknown>;
const page = fixtures.page as Input;
const drawing = fixtures.drawing as Input;

describe('parsePage', () => {
  it('reads the fields and the drawing box', () => {
    const r = parsePage(page);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.area).toEqual({ rai: 2, ngan: 3, wah: 94.7, sqm: 4778.8 });
    expect(r.value.scale).toBe(1000);
    expect(r.value.box).toEqual({ left: 0.25, top: 0.26, right: 0.788, bottom: 0.551 });
    expect(r.value.warnings).toEqual([]);
  });

  it('says when it is not a deed, has no drawing, or no tool was called', () => {
    expect(parsePage({ ...page, is_land_document: false })).toEqual({ ok: false, code: 'not_a_deed' });
    expect(parsePage({ ...page, drawing_found: false })).toEqual({ ok: false, code: 'no_drawing' });
    expect(parsePage({ ...page, drawing_box: { left: 0.5, top: 0.5, right: 0.505, bottom: 0.9 } })).toEqual({ ok: false, code: 'no_drawing' });
    expect(parsePage(fixtures.noCorners as Input | null)).toEqual({ ok: false, code: 'unreadable' });
  });

  it('keeps going without an area or scale, with warnings', () => {
    const r = parsePage({ ...page, area_rai: null, area_ngan: null, area_wah: null, scale_denominator: null });
    expect(r.ok && r.value.area).toBeNull();
    expect(r.ok && r.value.warnings).toEqual(['no_area', 'no_scale']);
  });
});

describe('readArea', () => {
  it('converts rai, ngan and wah to sq m', () => {
    expect(readArea({ area_rai: 12, area_ngan: 1, area_wah: 61 })?.sqm).toBe(19844);
    expect(readArea({ area_rai: 0, area_ngan: 1, area_wah: 12.8 })?.sqm).toBe(451.2);
    // A part left out counts as nothing, as "-" on a deed.
    expect(readArea({ area_rai: null, area_ngan: null, area_wah: 50 })?.sqm).toBe(200);
  });

  it('refuses parts out of range', () => {
    expect(readArea({ area_rai: 1, area_ngan: 4, area_wah: 0 })).toBeNull();
    expect(readArea({ area_rai: 1, area_ngan: 0, area_wah: 100 })).toBeNull();
    expect(readArea({ area_rai: 1.5, area_ngan: 0, area_wah: 0 })).toBeNull();
    expect(readArea({ area_rai: 0, area_ngan: 0, area_wah: 0 })).toBeNull();
    expect(readArea({ area_rai: 'two', area_ngan: 0, area_wah: 0 })).toBeNull();
  });
});

describe('parseDrawing', () => {
  it('reads corners, road edge, north and printed lengths', () => {
    const r = parseDrawing(drawing);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.corners).toHaveLength(4);
    expect(r.value.corners[0]).toEqual({ x: 0.172, y: 0.212 });
    expect(r.value.roadEdge).toBe(0);
    expect(r.value.northTurnDeg).toBe(0);
    expect(r.value.edgeLengthsM).toEqual([81.29, 57.74, 77.62, 62.71]);
    expect(r.value.scale).toBe(1000);
    expect(r.value.warnings).toEqual([]);
  });

  it('cleans up: clamps to the picture, drops a repeated corner and a closing repeat', () => {
    const r = parseDrawing({
      ...drawing,
      corners: [{ x: -0.1, y: 0.2 }, { x: 0.5, y: 0.2 }, { x: 0.5, y: 0.2 }, { x: 0.5, y: 1.3 }, { x: 'a', y: 0 }, { x: 0, y: 0.2 }],
      edge_lengths_m: [],
    });
    expect(r.ok && r.value.corners).toEqual([{ x: 0, y: 0.2 }, { x: 0.5, y: 0.2 }, { x: 0.5, y: 1 }]);
  });

  it('drops a road edge or printed lengths that do not fit the corners, with a warning', () => {
    const r = parseDrawing({ ...drawing, road_edge_start: 7, north_turn_deg: 350, edge_lengths_m: [1, 2] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.roadEdge).toBeNull();
    expect(r.value.northTurnDeg).toBe(-10);
    expect(r.value.edgeLengthsM).toBeNull();
    expect(r.value.warnings).toEqual(['lengths_unmatched', 'no_road']);
  });

  it('warns at under 3 corners and fails with none', () => {
    const two = parseDrawing({ ...drawing, corners: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }], edge_lengths_m: [] });
    expect(two.ok && two.value.warnings).toContain('few_corners');
    expect(parseDrawing({ ...drawing, corners: [] })).toEqual({ ok: false, code: 'no_drawing' });
    expect(parseDrawing({ ...drawing, drawing_found: false })).toEqual({ ok: false, code: 'no_drawing' });
  });
});

describe('parsePdf', () => {
  it('reads fields and drawing in one, with the page size', () => {
    const r = parsePdf(fixtures.pdfLike as Input, { width: 210, height: 297 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.area?.sqm).toBe(4778.8);
    expect(r.value.corners).toHaveLength(4);
    expect(r.value.pageSizeMm).toEqual({ width: 210, height: 297 });
  });
});

describe('toolInput and pdfPageSizeMm', () => {
  it('finds the tool call among other content and ignores free text', () => {
    const content = [{ type: 'text', text: 'Owner: someone' }, { type: 'tool_use', name: 'deed_reading', input: page }];
    expect(toolInput(content, 'deed_reading')).toBe(page);
    expect(toolInput([{ type: 'text', text: '{}' }], 'deed_reading')).toBeNull();
  });

  it('reads an A4 MediaBox in mm', () => {
    const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Page /MediaBox [0 0 595.28 841.89] >>');
    expect(pdfPageSizeMm(pdf)).toEqual({ width: 210, height: 297 });
    expect(pdfPageSizeMm(new TextEncoder().encode('%PDF-1.7 no box'))).toBeNull();
  });
});

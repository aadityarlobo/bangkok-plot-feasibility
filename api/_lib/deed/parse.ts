// Turns the model's tool input into the endpoint's reply, checking every number. Pure: no I/O, no logging.
// Nothing from the reply's free text is passed on, so no name or ID number can leave through here.

export interface Point {
  x: number;
  y: number;
}

export interface DeedArea {
  rai: number;
  ngan: number;
  wah: number;
  sqm: number;
}

/** Codes for what the reading left out or found odd; the screen words them. */
export type DeedWarning = 'no_area' | 'no_scale' | 'no_north' | 'no_road' | 'few_corners' | 'lengths_unmatched';

export interface PageReply {
  stage: 'page';
  area: DeedArea | null;
  scale: number | null;
  box: { left: number; top: number; right: number; bottom: number };
  warnings: DeedWarning[];
}

export interface DrawingReply {
  stage: 'drawing';
  corners: Point[];
  roadEdge: number | null;
  northTurnDeg: number | null;
  edgeLengthsM: number[] | null;
  scale: number | null;
  warnings: DeedWarning[];
}

export interface PdfReply extends Omit<DrawingReply, 'stage'> {
  stage: 'pdf';
  area: DeedArea | null;
  /** The first page's size, mm, when the file states it plainly; null otherwise. */
  pageSizeMm: { width: number; height: number } | null;
}

export type ParseFailure = 'not_a_deed' | 'no_drawing' | 'unreadable';
export type Parsed<T> = { ok: true; value: T } | { ok: false; code: ParseFailure };

type Input = Record<string, unknown>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
const unit = (v: number) => Math.min(1, Math.max(0, v));

/** The tool input from the reply content, or null when the model did not call the tool. */
export function toolInput(content: unknown[], name: string): Input | null {
  for (const c of content) {
    const b = c as { type?: unknown; name?: unknown; input?: unknown };
    if (b && b.type === 'tool_use' && b.name === name && b.input && typeof b.input === 'object') return b.input as Input;
  }
  return null;
}

/** Rai, ngan and wah with the area in sq m (1 rai = 1,600, 1 ngan = 400, 1 wah = 4). Null unless all parts are sane. */
export function readArea(input: Input): DeedArea | null {
  const rai = input.area_rai;
  const ngan = input.area_ngan;
  const wah = input.area_wah;
  // A part that was left out while another was read counts as 0, as the deed writes "-" for an empty part.
  if (rai == null && ngan == null && wah == null) return null;
  const r = rai == null ? 0 : rai;
  const n = ngan == null ? 0 : ngan;
  const w = wah == null ? 0 : wah;
  if (!isNum(r) || !isNum(n) || !isNum(w)) return null;
  if (r < 0 || r > 100000 || !Number.isInteger(r) || n < 0 || n > 3 || !Number.isInteger(n) || w < 0 || w >= 100) return null;
  const sqm = r * 1600 + n * 400 + w * 4;
  if (!(sqm > 0)) return null;
  return { rai: r, ngan: n, wah: round(w, 2), sqm: round(sqm, 2) };
}

function readScale(v: unknown): number | null {
  return isNum(v) && Number.isInteger(v) && v >= 50 && v <= 100000 ? v : null;
}

export function parsePage(input: Input | null): Parsed<PageReply> {
  if (!input) return { ok: false, code: 'unreadable' };
  if (input.is_land_document !== true) return { ok: false, code: 'not_a_deed' };
  const b = input.drawing_box as Record<string, unknown> | undefined;
  if (input.drawing_found !== true || !b || ![b.left, b.top, b.right, b.bottom].every(isNum)) return { ok: false, code: 'no_drawing' };
  const box = { left: unit(b.left as number), top: unit(b.top as number), right: unit(b.right as number), bottom: unit(b.bottom as number) };
  if (box.right - box.left < 0.02 || box.bottom - box.top < 0.02) return { ok: false, code: 'no_drawing' };
  const area = readArea(input);
  const scale = readScale(input.scale_denominator);
  const warnings: DeedWarning[] = [];
  if (!area) warnings.push('no_area');
  if (scale === null) warnings.push('no_scale');
  return { ok: true, value: { stage: 'page', area, scale, box, warnings } };
}

/** The drawing part, shared by a cut-out reading and a PDF reading. */
function readDrawing(input: Input): Parsed<Omit<DrawingReply, 'stage' | 'scale'>> {
  if (input.drawing_found !== true) return { ok: false, code: 'no_drawing' };
  const raw = Array.isArray(input.corners) ? input.corners : [];
  const corners: Point[] = [];
  for (const p of raw as { x?: unknown; y?: unknown }[]) {
    if (!p || !isNum(p.x) || !isNum(p.y)) continue;
    const q = { x: round(unit(p.x), 4), y: round(unit(p.y), 4) };
    // A corner repeated straight after itself (or the first repeated at the end) is one corner.
    const last = corners[corners.length - 1];
    if (last && Math.hypot(last.x - q.x, last.y - q.y) < 1e-4) continue;
    corners.push(q);
  }
  if (corners.length > 2 && Math.hypot(corners[0].x - corners[corners.length - 1].x, corners[0].y - corners[corners.length - 1].y) < 1e-4) corners.pop();
  if (corners.length === 0) return { ok: false, code: 'no_drawing' };
  const n = corners.length;
  const re = input.road_edge_start;
  const roadEdge = isNum(re) && Number.isInteger(re) && re >= 0 && re < n && n >= 3 ? re : null;
  const nt = input.north_turn_deg;
  const northTurnDeg = isNum(nt) ? round(((((nt + 180) % 360) + 360) % 360) - 180, 1) : null;
  const lens = Array.isArray(input.edge_lengths_m) ? (input.edge_lengths_m as unknown[]) : [];
  const warnings: DeedWarning[] = [];
  let edgeLengthsM: number[] | null = null;
  if (lens.length > 0) {
    if (lens.length === n && lens.every((v) => isNum(v) && v > 0 && v < 10000)) edgeLengthsM = (lens as number[]).map((v) => round(v, 2));
    else warnings.push('lengths_unmatched');
  }
  if (n < 3) warnings.push('few_corners');
  if (roadEdge === null) warnings.push('no_road');
  if (northTurnDeg === null) warnings.push('no_north');
  return { ok: true, value: { corners, roadEdge, northTurnDeg, edgeLengthsM, warnings } };
}

export function parseDrawing(input: Input | null): Parsed<DrawingReply> {
  if (!input) return { ok: false, code: 'unreadable' };
  const d = readDrawing(input);
  if (!d.ok) return d;
  const scale = readScale(input.scale_denominator);
  return { ok: true, value: { stage: 'drawing', ...d.value, scale } };
}

export function parsePdf(input: Input | null, pageSizeMm: PdfReply['pageSizeMm']): Parsed<PdfReply> {
  if (!input) return { ok: false, code: 'unreadable' };
  if (input.is_land_document !== true) return { ok: false, code: 'not_a_deed' };
  const d = readDrawing(input);
  if (!d.ok) return d;
  const area = readArea(input);
  const scale = readScale(input.scale_denominator);
  const warnings = [...d.value.warnings];
  if (!area) warnings.unshift('no_area');
  if (scale === null) warnings.push('no_scale');
  return { ok: true, value: { stage: 'pdf', ...d.value, warnings, area, scale, pageSizeMm } };
}

/**
 * The first page's size in mm from the first plain /MediaBox in the file, or null (a box kept inside a
 * compressed object stream is not read). Only the first 256 KB are searched.
 */
export function pdfPageSizeMm(bytes: Uint8Array): { width: number; height: number } | null {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 256 * 1024));
  const m = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/.exec(head);
  if (!m) return null;
  const [x0, y0, x1, y1] = m.slice(1).map(Number);
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  if (!(w > 0 && h > 0)) return null;
  const mm = (pt: number) => round((pt / 72) * 25.4, 1);
  return { width: mm(w), height: mm(h) };
}

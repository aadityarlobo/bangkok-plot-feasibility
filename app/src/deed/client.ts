// Sends a deed to /api/read-deed and gathers the reading. A picture goes in two requests: the whole page,
// shrunk to a long side of 1,568 px (the size measured), for the area, scale and the drawing's box; then the
// drawing cut from the full-size picture here in the browser. A PDF goes whole, in one request. Nothing is
// kept: the picture stays in this page's memory until the reading is closed.

import type { XY } from '../data/geo';
import type { DeedArea, DeedWarning, DrawingReply, PageReply, PdfReply } from '../../../api/_lib/deed/parse';

export type { DeedArea, DeedWarning };

const MAX_SIDE = 1568;
const CUT_MARGIN = 0.1;
export const MAX_PDF_BYTES = 3_000_000;
const A4 = { width: 210, height: 297 };

export interface DeedReading {
  /** What the review draws on: the picture (its object URL and size in pixels), or a blank PDF page. */
  paper: { kind: 'picture'; url: string; width: number; height: number } | { kind: 'pdf'; width: number; height: number };
  /** The part of the paper to show first: the drawing with a margin, in paper units. */
  view: { x: number; y: number; width: number; height: number };
  /** Corners in paper units: picture pixels, or mm of a PDF page. */
  corners: XY[];
  /** Paper mm per paper unit, when the paper's real size is known (a PDF that states its page size). */
  mmPerUnit: number | null;
  roadEdge: number | null;
  northTurnDeg: number | null;
  edgeLengthsM: number[] | null;
  scale: number | null;
  area: DeedArea | null;
  warnings: DeedWarning[];
}

export class DeedReadError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  not_a_deed: 'This does not look like a title deed or survey plan. Try another picture, or draw the plot.',
  no_drawing: 'No plot drawing was found on this paper. Try a picture of the side with the drawing, or draw the plot.',
  unreadable: 'The deed could not be read. Try a sharper, straighter picture, or draw the plot.',
  not_configured: 'Reading deeds is not set up here. Draw the plot instead.',
  not_found: 'Reading deeds is not set up here. Draw the plot instead.',
  rate_limited: 'Too many deeds read from here this hour. Try again later, or draw the plot.',
  busy: 'The reader is busy. Try again later, or draw the plot.',
  overloaded: 'The reader is busy. Try again shortly, or draw the plot.',
  timeout: 'Reading took too long. Try again, or draw the plot.',
  upstream: 'The deed could not be read just now. Try again, or draw the plot.',
  too_large: 'The file is too large. Use a PDF under 3 MB or a picture.',
  too_many_pages: 'The PDF has too many pages. Send a PDF of only the page with the drawing, or a picture of it.',
  network: 'The reader could not be reached. Check the connection and try again.',
  unsupported: 'This file cannot be opened here. Use a JPEG, PNG or PDF.',
};

export function messageFor(code: string): string {
  return MESSAGES[code] ?? MESSAGES.upstream;
}

async function post<T>(body: unknown, signal: AbortSignal): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch('/api/read-deed', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new DeedReadError('network', messageFor('network'));
  }
  let data: unknown = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  if (!resp.ok) {
    const code = (data as { error?: { code?: unknown } } | null)?.error?.code;
    const c = typeof code === 'string' ? code : resp.status === 404 ? 'not_found' : 'upstream';
    throw new DeedReadError(c, messageFor(c));
  }
  return data as T;
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new DeedReadError('unsupported', messageFor('unsupported')));
    r.readAsDataURL(blob);
  });
}

/** A JPEG of part of a bitmap, shrunk to a long side of at most MAX_SIDE. */
async function jpegOf(bitmap: ImageBitmap, sx: number, sy: number, sw: number, sh: number, quality: number): Promise<string> {
  const k = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * k));
  canvas.height = Math.max(1, Math.round(sh * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new DeedReadError('unsupported', messageFor('unsupported'));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new DeedReadError('unsupported', messageFor('unsupported'));
  return base64Of(blob);
}

export function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/** Reads a deed picture or PDF. Throws DeedReadError (or an AbortError when cancelled). */
export async function readDeed(file: File, signal: AbortSignal): Promise<DeedReading> {
  return isPdf(file) ? readPdf(file, signal) : readPicture(file, signal);
}

async function readPicture(file: File, signal: AbortSignal): Promise<DeedReading> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new DeedReadError('unsupported', messageFor('unsupported'));
  }
  try {
    const W = bitmap.width;
    const H = bitmap.height;
    const page = await post<PageReply>({ stage: 'page', mediaType: 'image/jpeg', data: await jpegOf(bitmap, 0, 0, W, H, 0.88) }, signal);
    const b = page.box;
    const bw = (b.right - b.left) * W;
    const bh = (b.bottom - b.top) * H;
    const x0 = Math.max(0, Math.floor(b.left * W - CUT_MARGIN * bw));
    const y0 = Math.max(0, Math.floor(b.top * H - CUT_MARGIN * bh));
    const x1 = Math.min(W, Math.ceil(b.right * W + CUT_MARGIN * bw));
    const y1 = Math.min(H, Math.ceil(b.bottom * H + CUT_MARGIN * bh));
    const cw = x1 - x0;
    const ch = y1 - y0;
    const drawing = await post<DrawingReply>({ stage: 'drawing', mediaType: 'image/jpeg', data: await jpegOf(bitmap, x0, y0, cw, ch, 0.92) }, signal);
    const corners: XY[] = drawing.corners.map((p) => [x0 + p.x * cw, y0 + p.y * ch]);
    const warnings = [...new Set([...page.warnings.filter((w) => w !== 'no_scale' || drawing.scale === null), ...drawing.warnings])];
    return {
      paper: { kind: 'picture', url: URL.createObjectURL(file), width: W, height: H },
      view: { x: x0, y: y0, width: cw, height: ch },
      corners,
      mmPerUnit: null,
      roadEdge: drawing.roadEdge,
      northTurnDeg: drawing.northTurnDeg,
      edgeLengthsM: drawing.edgeLengthsM,
      scale: drawing.scale ?? page.scale,
      area: page.area,
      warnings,
    };
  } finally {
    bitmap.close();
  }
}

async function readPdf(file: File, signal: AbortSignal): Promise<DeedReading> {
  if (file.size > MAX_PDF_BYTES) throw new DeedReadError('too_large', messageFor('too_large'));
  const r = await post<PdfReply>({ stage: 'pdf', data: await base64Of(file) }, signal);
  const size = r.pageSizeMm ?? A4;
  const corners: XY[] = r.corners.map((p) => [p.x * size.width, p.y * size.height]);
  return {
    paper: { kind: 'pdf', width: size.width, height: size.height },
    view: viewAround(corners, size.width, size.height),
    corners,
    mmPerUnit: r.pageSizeMm ? 1 : null,
    roadEdge: r.roadEdge,
    northTurnDeg: r.northTurnDeg,
    edgeLengthsM: r.edgeLengthsM,
    scale: r.scale,
    area: r.area,
    warnings: r.warnings,
  };
}

/** A view around some points with a margin of a third of their size, inside the paper. */
export function viewAround(points: readonly XY[], width: number, height: number): DeedReading['view'] {
  if (points.length === 0) return { x: 0, y: 0, width, height };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const m = Math.max(w, h, Math.min(width, height) * 0.1) / 3;
  const x = Math.max(0, Math.min(...xs) - m);
  const y = Math.max(0, Math.min(...ys) - m);
  return { x, y, width: Math.min(width, Math.max(...xs) + m) - x, height: Math.min(height, Math.max(...ys) + m) - y };
}

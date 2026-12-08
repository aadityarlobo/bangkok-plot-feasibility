// POST /api/read-deed: reads a title deed's plot drawing and area with a Claude vision model.
//
// A picture is read in two requests (research/deed-reading.md, way B):
//   { stage: "page", mediaType, data }     the whole page, long side at most 1,568 px: area, scale, drawing box
//   { stage: "drawing", mediaType, data }  the drawing cut from the browser's full-size copy: the corners
// A PDF (at most 3 MB) is read in one: { stage: "pdf", data }, first page only.
// `data` is base64. The paper is sent to the model and nowhere else: it is never stored, logged or returned,
// and no name or ID number is read. Model: PLOT_DEED_MODEL, default claude-opus-5-5.

import { guard } from './_lib/guard';
import { callClaude, FAILURE } from './_lib/claude';
import { sendError, sendJson, type ApiRequest, type ApiResponse } from './_lib/http';
import { DRAWING_CALL, PAGE, PDF_CALL, SYSTEM, TOOL_NAME } from './_lib/deed/prompt';
import { parseDrawing, parsePage, parsePdf, pdfPageSizeMm, toolInput, type ParseFailure } from './_lib/deed/parse';

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 3_000_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DEFAULT_MODEL = 'claude-opus-5-5';

const PARSE_FAILURE: Record<ParseFailure, { status: number; message: string }> = {
  not_a_deed: { status: 422, message: 'This does not look like a title deed or survey plan.' },
  no_drawing: { status: 422, message: 'No plot drawing was found on this paper.' },
  unreadable: { status: 502, message: 'The deed could not be read. Try a sharper picture.' },
};

type Body = { stage: 'page' | 'drawing'; mediaType: string; data: string } | { stage: 'pdf'; data: string };

function readBody(body: unknown): Body | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.data !== 'string' || b.data.length < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) return null;
  if (b.stage === 'pdf') return { stage: 'pdf', data: b.data };
  if ((b.stage === 'page' || b.stage === 'drawing') && typeof b.mediaType === 'string' && IMAGE_TYPES.has(b.mediaType)) return { stage: b.stage, mediaType: b.mediaType, data: b.data };
  return null;
}

function decodedBytes(b64: string): number {
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ok = await guard(req, res, { name: 'read-deed', perHour: 12, maxBodyBytes: MAX_BODY_BYTES });
  if (!ok) return;
  const body = readBody(ok.body);
  if (!body) return sendError(res, 400, 'bad_request', 'Send a picture or a PDF of the deed.');

  let source: Record<string, unknown>;
  let call: { tool: unknown; text: string };
  let pageSizeMm: ReturnType<typeof pdfPageSizeMm> = null;
  if (body.stage === 'pdf') {
    if (decodedBytes(body.data) > MAX_PDF_BYTES) return sendError(res, 413, 'too_large', 'The PDF is larger than 3 MB.');
    const bytes = Uint8Array.from(atob(body.data.slice(0, Math.ceil((256 * 1024 * 4) / 3 / 4) * 4)), (c) => c.charCodeAt(0));
    if (new TextDecoder('latin1').decode(bytes.subarray(0, 5)) !== '%PDF-') return sendError(res, 400, 'bad_request', 'This file is not a PDF.');
    pageSizeMm = pdfPageSizeMm(bytes);
    source = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.data } };
    call = PDF_CALL;
  } else {
    source = { type: 'image', source: { type: 'base64', media_type: body.mediaType, data: body.data } };
    call = body.stage === 'page' ? PAGE : DRAWING_CALL;
  }

  const result = await callClaude({
    model: process.env.PLOT_DEED_MODEL || DEFAULT_MODEL,
    system: SYSTEM,
    max_tokens: 3000,
    tools: [call.tool],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: [source, { type: 'text', text: call.text }] }],
    timeoutMs: 50_000,
  });
  if (!result.ok) {
    const f = FAILURE[result.code];
    return sendError(res, f.status, result.code, result.code === 'not_configured' ? 'Reading deeds is not set up on this server.' : f.message.replace('The assistant', 'The reader'));
  }
  const input = toolInput(result.content, TOOL_NAME);
  const parsed = body.stage === 'pdf' ? parsePdf(input, pageSizeMm) : body.stage === 'page' ? parsePage(input) : parseDrawing(input);
  if (!parsed.ok) {
    const f = PARSE_FAILURE[parsed.code];
    return sendError(res, f.status, parsed.code, f.message);
  }
  sendJson(res, 200, parsed.value);
}

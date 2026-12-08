// POST /api/read-deed: reads a title deed's plot drawing and area with a Claude vision model.
//
// A picture is read in two requests (research/deed-reading.md, way B):
//   { stage: "page", mediaType, data }     the whole page, long side at most 1,568 px: area, scale, drawing box
//   { stage: "drawing", mediaType, data }  the drawing cut from the browser's full-size copy: the corners
// A PDF (at most 3 MB) is read in one: { stage: "pdf", data }, first page only.
// `data` is base64. The paper is sent to the model and nowhere else: it is never stored, logged or returned,
// and no name or ID number is read. Model: PLOT_DEED_MODEL, default claude-opus-5-5.
//
// Cost is held before the model sees anything: a picture must really be a JPEG, PNG or WebP no larger than
// the browser sends, and a PDF must count no more than MAX_PDF_TOKENS input tokens (Anthropic bills every
// page of a PDF, whatever the prompt asks), counted first by the free token counting endpoint.

import { guard } from './_lib/guard';
import { callClaude, countTokens, FAILURE, type ClaudeRequest } from './_lib/claude';
import { safely, sendError, sendJson, type ApiRequest, type ApiResponse } from './_lib/http';
import { DRAWING_CALL, PAGE, PDF_CALL, SYSTEM, TOOL_NAME } from './_lib/deed/prompt';
import { parseDrawing, parsePage, parsePdf, pdfPageSizeMm, toolInput, type ParseFailure } from './_lib/deed/parse';
import { isPdfBytes, MAX_IMAGE_SIDE, plainPageCount, sniffImage } from './_lib/deed/files';

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 3_000_000;
/** A PDF page that holds a deed counts about 1,600 tokens and the prompt and tool about 1,500: room for a few pages. */
export const MAX_PDF_TOKENS = 12_000;
/** Pages written plainly in the file above this are refused without asking Anthropic. */
const MAX_PLAIN_PAGES = 6;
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

const fromBase64 = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));

function failWith(res: ApiResponse, code: keyof typeof FAILURE) {
  const f = FAILURE[code];
  return sendError(res, f.status, code, code === 'not_configured' ? 'Reading deeds is not set up on this server.' : f.message.replace('The assistant', 'The reader'));
}

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ok = await guard(req, res, { name: 'read-deed', perHour: 12, maxBodyBytes: MAX_BODY_BYTES, globalPerHour: 120 });
  if (!ok) return;
  const body = readBody(ok.body);
  if (!body) return sendError(res, 400, 'bad_request', 'Send a picture or a PDF of the deed.');

  let source: Record<string, unknown>;
  let call: { tool: unknown; text: string };
  let pageSizeMm: ReturnType<typeof pdfPageSizeMm> = null;
  if (body.stage === 'pdf') {
    if (decodedBytes(body.data) > MAX_PDF_BYTES) return sendError(res, 413, 'too_large', 'The PDF is larger than 3 MB.');
    const bytes = fromBase64(body.data);
    if (!isPdfBytes(bytes)) return sendError(res, 400, 'bad_request', 'This file is not a PDF.');
    if (plainPageCount(bytes) > MAX_PLAIN_PAGES) return sendError(res, 413, 'too_many_pages', 'The PDF has too many pages. Send only the page with the drawing.');
    pageSizeMm = pdfPageSizeMm(bytes);
    source = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.data } };
    call = PDF_CALL;
  } else {
    // The picture's own bytes decide its type; one that is not a picture, or is larger than the browser
    // ever sends, is refused before the model sees it.
    const facts = sniffImage(fromBase64(body.data.slice(0, 64 * 1024 - ((64 * 1024) % 4))));
    if (!facts) return sendError(res, 400, 'bad_request', 'This file is not a JPEG, PNG or WebP picture.');
    if (facts.width < 1 || facts.height < 1 || Math.max(facts.width, facts.height) > MAX_IMAGE_SIDE) return sendError(res, 413, 'too_large', 'The picture is larger than this tool sends.');
    source = { type: 'image', source: { type: 'base64', media_type: facts.type, data: body.data } };
    call = body.stage === 'page' ? PAGE : DRAWING_CALL;
  }

  const request: ClaudeRequest = {
    model: process.env.PLOT_DEED_MODEL || DEFAULT_MODEL,
    system: SYSTEM,
    max_tokens: 3000,
    tools: [call.tool],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: [source, { type: 'text', text: call.text }] }],
    timeoutMs: 50_000,
  };
  if (body.stage === 'pdf') {
    const n = await countTokens({ ...request, timeoutMs: 10_000 });
    if (!n.ok) return failWith(res, n.code);
    if (n.tokens > MAX_PDF_TOKENS) return sendError(res, 413, 'too_many_pages', 'The PDF has too many pages. Send only the page with the drawing.');
  }

  const result = await callClaude(request);
  if (!result.ok) return failWith(res, result.code);
  const input = toolInput(result.content, TOOL_NAME);
  const parsed = body.stage === 'pdf' ? parsePdf(input, pageSizeMm) : body.stage === 'page' ? parsePage(input) : parseDrawing(input);
  if (!parsed.ok) {
    const f = PARSE_FAILURE[parsed.code];
    return sendError(res, f.status, parsed.code, f.message);
  }
  sendJson(res, 200, parsed.value);
}

export default safely(handler);

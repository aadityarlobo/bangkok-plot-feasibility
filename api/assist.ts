// POST /api/assist: { text, context } in, { actions, reply } out. The model turns plain words into
// actions on the tool's inputs and answers questions from the context the browser sent. The browser
// checks every action again before it changes anything.

import { guard } from './_lib/guard';
import { callClaude, FAILURE } from './_lib/claude';
import { safely, sendError, sendJson, type ApiRequest, type ApiResponse } from './_lib/http';
import { ASSIST_TOOL, readToolInput, TOOL_NAME } from './_lib/assist/schema';
import { SYSTEM_PROMPT, userMessage } from './_lib/assist/prompt';

export const MAX_TEXT_CHARS = 500;
export const MAX_CONTEXT_BYTES = 6 * 1024;
const DEFAULT_MODEL = 'claude-haiku-5-5';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const g = await guard(req, res, { name: 'assist', perHour: 60, maxBodyBytes: 10 * 1024 });
  if (!g) return;

  const body = g.body as { text?: unknown; context?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return sendError(res, 400, 'bad_request', 'Say or type something first.');
  if ([...text].length > MAX_TEXT_CHARS) return sendError(res, 413, 'too_long', `Keep it under ${MAX_TEXT_CHARS} characters.`);
  const context = body?.context;
  if (!context || typeof context !== 'object' || Array.isArray(context)) return sendError(res, 400, 'bad_request', 'The request has no context.');
  if (new TextEncoder().encode(JSON.stringify(context)).length > MAX_CONTEXT_BYTES) return sendError(res, 413, 'too_large', 'The context is too large.');

  const r = await callClaude({
    model: process.env.PLOT_ASSIST_MODEL || DEFAULT_MODEL,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage(context, text) }],
    tools: [ASSIST_TOOL],
    tool_choice: { type: 'tool', name: TOOL_NAME },
    max_tokens: 600,
    timeoutMs: 25_000,
  });
  if (!r.ok) {
    const f = FAILURE[r.code];
    return sendError(res, f.status, r.code, f.message);
  }
  const use = r.content.find((b) => b && b.type === 'tool_use' && b.name === TOOL_NAME);
  const out = readToolInput(use?.input);
  if (!out) return sendError(res, 502, 'upstream', FAILURE.upstream.message);
  sendJson(res, 200, { actions: out.actions, reply: out.reply, usage: r.usage });
}

export default safely(handler);

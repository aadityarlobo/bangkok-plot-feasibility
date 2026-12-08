// One call to the Claude Messages API with plain fetch. The key comes only from the environment.
// Nothing here logs the key, the request or the reply.

export interface ClaudeRequest {
  model: string;
  system?: string;
  messages: unknown[];
  tools?: unknown[];
  tool_choice?: unknown;
  max_tokens: number;
  timeoutMs?: number;
}

export type ClaudeFailure = 'not_configured' | 'upstream' | 'timeout' | 'overloaded';

export type ClaudeResult =
  | { ok: true; content: any[]; usage: { input_tokens: number; output_tokens: number } }
  | { ok: false; code: ClaudeFailure };

const URL_MESSAGES = 'https://api.anthropic.com/v1/messages';
const DEFAULT_TIMEOUT_MS = 30_000;

/** HTTP status and message for each failure, in the shared error shape. */
export const FAILURE: Record<ClaudeFailure, { status: number; message: string }> = {
  not_configured: { status: 503, message: 'The assistant is not set up on this server.' },
  upstream: { status: 502, message: 'The assistant could not answer. Try again.' },
  timeout: { status: 504, message: 'The assistant took too long. Try again.' },
  overloaded: { status: 503, message: 'The assistant is busy. Try again shortly.' },
};

const URL_COUNT = 'https://api.anthropic.com/v1/messages/count_tokens';

/**
 * How many input tokens a request would cost, from Anthropic's token counting endpoint (free of charge).
 * Used before a call whose size the server cannot see, such as a PDF's pages.
 */
export async function countTokens(r: Omit<ClaudeRequest, 'max_tokens'>): Promise<{ ok: true; tokens: number } | { ok: false; code: ClaudeFailure }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ok: false, code: 'not_configured' };
  const body: Record<string, unknown> = { model: r.model, messages: r.messages };
  if (r.system !== undefined) body.system = r.system;
  if (r.tools !== undefined) body.tools = r.tools;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), r.timeoutMs ?? 10_000);
  try {
    const resp = await fetch(URL_COUNT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (resp.status === 429 || resp.status === 529 || resp.status === 503) return { ok: false, code: 'overloaded' };
    if (!resp.ok) return { ok: false, code: 'upstream' };
    const data = (await resp.json()) as { input_tokens?: unknown };
    return typeof data.input_tokens === 'number' && Number.isFinite(data.input_tokens) ? { ok: true, tokens: data.input_tokens } : { ok: false, code: 'upstream' };
  } catch {
    return { ok: false, code: ctrl.signal.aborted ? 'timeout' : 'upstream' };
  } finally {
    clearTimeout(timer);
  }
}

export async function callClaude(r: ClaudeRequest): Promise<ClaudeResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ok: false, code: 'not_configured' };
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...rest } = r;
  const body: Record<string, unknown> = { model: rest.model, max_tokens: rest.max_tokens, messages: rest.messages };
  if (rest.system !== undefined) body.system = rest.system;
  if (rest.tools !== undefined) body.tools = rest.tools;
  if (rest.tool_choice !== undefined) body.tool_choice = rest.tool_choice;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(URL_MESSAGES, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (resp.status === 429 || resp.status === 529 || resp.status === 503) return { ok: false, code: 'overloaded' };
    if (!resp.ok) return { ok: false, code: 'upstream' };
    const data = (await resp.json()) as { content?: unknown; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
    if (!Array.isArray(data.content)) return { ok: false, code: 'upstream' };
    const usage = {
      input_tokens: typeof data.usage?.input_tokens === 'number' ? data.usage.input_tokens : 0,
      output_tokens: typeof data.usage?.output_tokens === 'number' ? data.usage.output_tokens : 0,
    };
    return { ok: true, content: data.content, usage };
  } catch {
    if (ctrl.signal.aborted) return { ok: false, code: 'timeout' };
    return { ok: false, code: 'upstream' };
  } finally {
    clearTimeout(timer);
  }
}

// The small slice of Node's request and response that the handlers use. Vercel's Node functions and the
// Vite dev server both pass objects that fit these shapes, so the handlers need no framework types.

export interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  /** Vercel parses a JSON body into this; the dev server does the same before calling the handler. */
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string | number): unknown;
  end(chunk?: string): unknown;
}

export function sendJson(res: ApiResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(value));
}

/** Every refusal and failure has this one shape: { error: { code, message } }. */
export function sendError(res: ApiResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { error: { code, message } });
}

/**
 * Wraps a handler so that anything it throws becomes the plain 500 reply. The error is not logged: it
 * could quote part of the request (a JSON parser's message does).
 */
export function safely(fn: (req: ApiRequest, res: ApiResponse) => Promise<void>): (req: ApiRequest, res: ApiResponse) => Promise<void> {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch {
      try {
        sendError(res, 500, 'internal', 'Something went wrong. Try again.');
      } catch {
        // The reply was already under way; nothing more can be said.
      }
    }
  };
}

export function header(req: ApiRequest, name: string): string | undefined {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

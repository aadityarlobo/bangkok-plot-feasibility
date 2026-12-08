// The /api/assist handler with a mocked Anthropic API: the request it sends, the reply it returns, and
// its errors in the shared { error: { code, message } } shape. The key never appears in any output.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../../api/assist';
import { resetGuard } from '../../../api/_lib/guard';

interface FakeRes {
  statusCode: number;
  body: string;
  setHeader(n: string, v: string | number): void;
  end(c?: string): void;
}
const fakeRes = (): FakeRes => ({ statusCode: 200, body: '', setHeader() {}, end(c) { this.body = c ?? ''; } });
const req = (body: unknown) => ({
  method: 'POST',
  headers: { host: 'plot.example', origin: 'https://plot.example', 'content-type': 'application/json', 'x-forwarded-for': '9.9.9.9' },
  body,
});
const KEY = 'test-key-not-real';

beforeEach(() => {
  resetGuard();
  process.env.ANTHROPIC_API_KEY = KEY;
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.PLOT_ASSIST_MODEL;
});

function mockApi(status: number, json: unknown) {
  const fn = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(json), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('/api/assist', () => {
  it('forces the tool and returns its actions and reply', async () => {
    const fetchMock = mockApi(200, {
      content: [{ type: 'tool_use', name: 'respond', input: { actions: [{ type: 'building_type', value: 'office' }], reply: '' } }],
      usage: { input_tokens: 100, output_tokens: 20 },
    });
    const res = fakeRes();
    await handler(req({ text: 'make it an office', context: { inputs: {} } }), res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ actions: [{ type: 'building_type', value: 'office' }], reply: '', usage: { input_tokens: 100, output_tokens: 20 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['x-api-key']).toBe(KEY);
    const sent = JSON.parse(init.body as string);
    expect(sent).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 600, tool_choice: { type: 'tool', name: 'respond' } });
    expect(sent.tools[0]).toMatchObject({ name: 'respond', strict: true });
    expect(sent.messages[0].content).toContain('<user_words>\nmake it an office\n</user_words>');
    expect(res.body).not.toContain(KEY);
  });

  it('uses PLOT_ASSIST_MODEL when set', async () => {
    process.env.PLOT_ASSIST_MODEL = 'claude-sonnet-5-5';
    const fetchMock = mockApi(200, { content: [{ type: 'tool_use', name: 'respond', input: { actions: [], reply: 'x' } }], usage: {} });
    await handler(req({ text: 'hi', context: {} }), fakeRes());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).model).toBe('claude-sonnet-5-5');
  });

  it('gives 503 not_configured without a key, and calls nothing', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const fetchMock = mockApi(200, {});
    const res = fakeRes();
    await handler(req({ text: 'hi', context: {} }), res);
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body).error.code).toBe('not_configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks the text and the context', async () => {
    mockApi(200, {});
    const cases: [unknown, number, string][] = [
      [{ text: '   ', context: {} }, 400, 'bad_request'],
      [{ text: 'x'.repeat(501), context: {} }, 413, 'too_long'],
      [{ text: 'hi' }, 400, 'bad_request'],
      [{ text: 'hi', context: [] }, 400, 'bad_request'],
      [{ text: 'hi', context: { pad: 'x'.repeat(7000) } }, 413, 'too_large'],
    ];
    for (const [body, status, code] of cases) {
      const res = fakeRes();
      await handler(req(body), res);
      expect([res.statusCode, JSON.parse(res.body).error.code]).toEqual([status, code]);
    }
  });

  it('maps upstream failures to plain errors', async () => {
    for (const [status, code, http] of [
      [529, 'overloaded', 503],
      [500, 'upstream', 502],
      [400, 'upstream', 502],
    ] as const) {
      mockApi(status, { error: { message: 'secret detail' } });
      const res = fakeRes();
      await handler(req({ text: 'hi', context: {} }), res);
      expect(res.statusCode).toBe(http);
      expect(JSON.parse(res.body).error.code).toBe(code);
      expect(res.body).not.toContain('secret detail');
    }
    // A reply without the tool call.
    mockApi(200, { content: [{ type: 'text', text: 'hello' }], usage: {} });
    const res = fakeRes();
    await handler(req({ text: 'hi', context: {} }), res);
    expect(res.statusCode).toBe(502);
  });

  it('runs behind the guard (60 an hour for one address)', async () => {
    mockApi(200, { content: [{ type: 'tool_use', name: 'respond', input: { actions: [], reply: '' } }], usage: {} });
    for (let i = 0; i < 60; i++) await handler(req({ text: 'hi', context: {} }), fakeRes());
    const res = fakeRes();
    await handler(req({ text: 'hi', context: {} }), res);
    expect(res.statusCode).toBe(429);
  });
});

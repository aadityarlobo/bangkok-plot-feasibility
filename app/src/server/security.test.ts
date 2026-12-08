// The attacks in research/security-review.md that the server must refuse, each against the real handler
// or gate with a mocked Anthropic API. Every test here failed before its fix.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import assist from '../../../api/assist';
import readDeed, { MAX_PDF_TOKENS } from '../../../api/read-deed';
import { addressKey, clientIp, guard, resetGuard } from '../../../api/_lib/guard';
import { safely, type ApiRequest } from '../../../api/_lib/http';
import { fitsActionSchema, readToolInput } from '../../../api/_lib/assist/schema';
import { plainPageCount, sniffImage } from '../../../api/_lib/deed/files';

interface FakeRes {
  statusCode: number;
  body: string;
  setHeader(n: string, v: string | number): void;
  end(c?: string): void;
}
const fakeRes = (): FakeRes => ({ statusCode: 200, body: '', setHeader() {}, end(c) { this.body = c ?? ''; } });
const code = (r: FakeRes) => JSON.parse(r.body).error?.code as string | undefined;

function req(body: unknown, h: Record<string, string> = {}, socketIp = '203.0.113.9'): ApiRequest {
  return { method: 'POST', headers: { host: 'plot.example', origin: 'https://plot.example', 'content-type': 'application/json', ...h }, body, socket: { remoteAddress: socketIp } };
}
const OPTS = { name: 't', perHour: 2, maxBodyBytes: 100_000 };

function mockApi(handler: (url: string, body: Record<string, unknown>) => { status: number; json: unknown }) {
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    const r = handler(url, JSON.parse(init.body as string));
    return new Response(JSON.stringify(r.json), { status: r.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** A PNG header for a picture of w by h, padded so the base64 is long enough. */
function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(200);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
/** A JPEG header (SOI, APP0, SOF0) for a picture of w by h. */
function jpeg(w: number, h: number): Uint8Array {
  const b = new Uint8Array(200);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  b.set([0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3], 20);
  return b;
}
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const pdf = (pages: number) => Buffer.from('%PDF-1.7\n' + Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj\n`).join('') + '2 0 obj << /Type /Pages /Count ' + pages + ' >> endobj\n'.padEnd(200, ' ')).toString('base64');

const PAGE_REPLY = {
  content: [{ type: 'tool_use', name: 'deed_reading', input: { is_land_document: true, drawing_found: true, drawing_box: { left: 0.1, top: 0.1, right: 0.6, bottom: 0.6 }, area_rai: 1, area_ngan: 0, area_wah: 0, scale_denominator: 500 } }],
  usage: { input_tokens: 1, output_tokens: 1 },
};

beforeEach(() => {
  resetGuard();
  process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.VERCEL;
});

describe('the address behind the hourly limit', () => {
  it('ignores a forged X-Forwarded-For off Vercel', async () => {
    expect(clientIp(req({}, { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' }))).toBe('203.0.113.9');
    // So changing the header every time does not get past the limit.
    for (let i = 0; i < 2; i++) expect(await guard(req({}, { 'x-forwarded-for': `9.9.9.${i}` }), fakeRes(), OPTS)).not.toBeNull();
    const res = fakeRes();
    expect(await guard(req({}, { 'x-forwarded-for': '9.9.9.99' }), res, OPTS)).toBeNull();
    expect(code(res)).toBe('rate_limited');
  });

  it('believes X-Forwarded-For on Vercel, which overwrites it', () => {
    process.env.VERCEL = '1';
    expect(clientIp(req({}, { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4');
  });

  it('counts an IPv6 address by its /64', async () => {
    expect(addressKey('2001:db8:aa:bb:1:2:3:4')).toBe('2001:db8:aa:bb::/64');
    expect(addressKey('2001:db8:aa:bb::9')).toBe('2001:db8:aa:bb::/64');
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(addressKey('::ffff:198.51.100.7')).toBe('198.51.100.7');
    expect(addressKey('[2001:db8:aa:bb::1]:443')).toBe('2001:db8:aa:bb::/64');
    for (let i = 0; i < 2; i++) expect(await guard(req({}, {}, `2001:db8:aa:bb::${i + 1}`), fakeRes(), OPTS)).not.toBeNull();
    expect(await guard(req({}, {}, '2001:db8:aa:bb:ffff::7'), fakeRes(), OPTS)).toBeNull();
  });

  it('keeps a separate instance cap for each endpoint', async () => {
    const o = { ...OPTS, perHour: 100, globalPerHour: 2 };
    for (let i = 0; i < 2; i++) expect(await guard(req({}, {}, `198.51.100.${i}`), fakeRes(), o)).not.toBeNull();
    const res = fakeRes();
    expect(await guard(req({}, {}, '198.51.100.50'), res, o)).toBeNull();
    expect(code(res)).toBe('busy');
    // The other endpoint is not starved by this one.
    expect(await guard(req({}, {}, '198.51.100.51'), fakeRes(), { ...o, name: 'other' })).not.toBeNull();
  });
});

describe('the same-site check', () => {
  it('does not take a forged localhost Origin on a real host', async () => {
    const res = fakeRes();
    expect(await guard(req({}, { origin: 'http://localhost' }), res, OPTS)).toBeNull();
    expect(code(res)).toBe('forbidden_origin');
    expect(await guard(req({}, { origin: 'http://127.0.0.1:5304', host: '127.0.0.1:5304' }), fakeRes(), OPTS)).not.toBeNull();
    expect(await guard(req({}, { origin: 'http://localhost:5304', host: '127.0.0.1:5304' }), fakeRes(), OPTS)).not.toBeNull();
  });

  it('does not take a forged X-Forwarded-Host off Vercel', async () => {
    expect(await guard(req({}, { origin: 'https://evil.example', 'x-forwarded-host': 'evil.example' }), fakeRes(), OPTS)).toBeNull();
  });

  it("refuses when the browser's Sec-Fetch-Site says another site", async () => {
    expect(await guard(req({}, { 'sec-fetch-site': 'cross-site' }), fakeRes(), OPTS)).toBeNull();
    expect(await guard(req({}, { 'sec-fetch-site': 'same-site' }), fakeRes(), OPTS)).toBeNull();
    expect(await guard(req({}, { 'sec-fetch-site': 'same-origin' }), fakeRes(), OPTS)).not.toBeNull();
  });

  it('wants application/json exactly', async () => {
    const res = fakeRes();
    expect(await guard(req({}, { 'content-type': 'application/jsonx' }), res, OPTS)).toBeNull();
    expect(res.statusCode).toBe(415);
    expect(await guard(req({}, { 'content-type': 'application/json; charset=utf-8' }), fakeRes(), OPTS)).not.toBeNull();
  });
});

describe('deeply nested JSON', () => {
  const deep = (n: number) => `{"text":"hi","context":{"a":${'['.repeat(n)}${']'.repeat(n)}}}`;

  it('is refused as text before parsing, and as a parsed body, with a plain 400', async () => {
    const asText = fakeRes();
    expect(await guard(req(deep(40)), asText, OPTS)).toBeNull();
    expect(asText.statusCode).toBe(400);
    const asValue = fakeRes();
    expect(await guard(req(JSON.parse(deep(40))), asValue, OPTS)).toBeNull();
    expect(asValue.statusCode).toBe(400);
    // Brackets inside strings are text, not nesting.
    expect(await guard(req(JSON.stringify({ text: '['.repeat(500) })), fakeRes(), OPTS)).not.toBeNull();
  });

  it('does not crash /api/assist (it overflowed the stack at 5,050 levels)', async () => {
    const fetchMock = mockApi(() => ({ status: 200, json: {} }));
    const res = fakeRes();
    await assist(req(JSON.parse(deep(6000))), res);
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a handler that throws gives the plain 500, never the error', async () => {
    const res = fakeRes();
    await safely(async () => {
      throw new Error('Unexpected token in JSON: "secret words from the body"');
    })(req({}), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret');
  });
});

describe('/api/assist actions', () => {
  it('drops actions outside the schema even if the model sends them', async () => {
    expect(fitsActionSchema({ type: 'floor_height', metres: 3.5 })).toBe(true);
    expect(fitsActionSchema({ type: 'road_sides', frontage: null, depth: 30 })).toBe(true);
    expect(fitsActionSchema({ type: 'load_example' })).toBe(true);
    expect(fitsActionSchema({ type: 'run_js', code: 'alert(1)' })).toBe(false);
    expect(fitsActionSchema({ type: 'floor_height', metres: '3.5' })).toBe(false);
    expect(fitsActionSchema({ type: 'floor_height', metres: 3.5, html: '<img>' })).toBe(false);
    expect(fitsActionSchema({ type: 'building_type', value: 'casino' })).toBe(false);
    expect(fitsActionSchema({ type: 'road_width', road: 'R1'.repeat(50), metres: 10 })).toBe(false);
    mockApi(() => ({
      status: 200,
      json: { content: [{ type: 'tool_use', name: 'respond', input: { actions: [{ type: 'run_js', code: 'x' }, { type: 'theme', value: 'dark' }, { type: 'compare', design: 'Z' }], reply: '' } }], usage: {} },
    }));
    const res = fakeRes();
    await assist(req({ text: 'go', context: {} }), res);
    expect(JSON.parse(res.body).actions).toEqual([{ type: 'theme', value: 'dark' }]);
    expect(readToolInput({ actions: Array(20).fill({ type: 'load_example' }), reply: 'x'.repeat(700) })).toEqual({ actions: Array(12).fill({ type: 'load_example' }), reply: 'x'.repeat(600) });
  });
});

describe('/api/read-deed uploads', () => {
  it('finds the real type and size of a picture', () => {
    expect(sniffImage(png(1200, 800))).toEqual({ type: 'image/png', width: 1200, height: 800 });
    expect(sniffImage(jpeg(1568, 1100))).toEqual({ type: 'image/jpeg', width: 1568, height: 1100 });
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'.padEnd(100)))).toBeNull();
  });

  it('refuses bytes that are not a picture, without calling the model', async () => {
    const fetchMock = mockApi(() => ({ status: 200, json: PAGE_REPLY }));
    const res = fakeRes();
    await readDeed(req({ stage: 'page', mediaType: 'image/jpeg', data: b64(new TextEncoder().encode('MZ'.padEnd(200, 'x'))) }), res);
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a picture larger than the browser sends (a huge picture in few bytes)', async () => {
    const fetchMock = mockApi(() => ({ status: 200, json: PAGE_REPLY }));
    const res = fakeRes();
    await readDeed(req({ stage: 'page', mediaType: 'image/png', data: b64(png(7900, 7900)) }), res);
    expect(res.statusCode).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the type the bytes have, not the type the request states', async () => {
    const fetchMock = mockApi(() => ({ status: 200, json: PAGE_REPLY }));
    const res = fakeRes();
    await readDeed(req({ stage: 'page', mediaType: 'image/jpeg', data: b64(png(1200, 800)) }), res);
    expect(res.statusCode).toBe(200);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.messages[0].content[0].source.media_type).toBe('image/png');
  });

  it('refuses a PDF with many plain pages without calling anything', async () => {
    expect(plainPageCount(Buffer.from(pdf(3), 'base64'))).toBe(3);
    const fetchMock = mockApi(() => ({ status: 200, json: PAGE_REPLY }));
    const res = fakeRes();
    await readDeed(req({ stage: 'pdf', data: pdf(90) }), res);
    expect(res.statusCode).toBe(413);
    expect(code(res)).toBe('too_many_pages');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('counts the tokens of a PDF first and refuses one over the cap (90 pages counted 142,871)', async () => {
    const fetchMock = mockApi((url) => (url.endsWith('/count_tokens') ? { status: 200, json: { input_tokens: 142_871 } } : { status: 200, json: PAGE_REPLY }));
    const res = fakeRes();
    await readDeed(req({ stage: 'pdf', data: pdf(1) }), res);
    expect(res.statusCode).toBe(413);
    expect(code(res)).toBe('too_many_pages');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['https://api.anthropic.com/v1/messages/count_tokens']);
  });

  it('reads a PDF under the cap, and refuses when the count cannot be had', async () => {
    const reply = { ...PAGE_REPLY, content: [{ type: 'tool_use', name: 'deed_reading', input: { is_land_document: true, drawing_found: true, corners: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }], road_edge_start: 0, north_turn_deg: 0, edge_lengths_m: [], area_rai: 1, area_ngan: 0, area_wah: 0, scale_denominator: 500 } }] };
    const ok = mockApi((url) => (url.endsWith('/count_tokens') ? { status: 200, json: { input_tokens: MAX_PDF_TOKENS - 1 } } : { status: 200, json: reply }));
    const res = fakeRes();
    await readDeed(req({ stage: 'pdf', data: pdf(1) }), res);
    expect(res.statusCode).toBe(200);
    expect(ok).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
    const down = mockApi((url) => (url.endsWith('/count_tokens') ? { status: 500, json: {} } : { status: 200, json: reply }));
    const res2 = fakeRes();
    await readDeed(req({ stage: 'pdf', data: pdf(1) }, {}, '198.51.100.200'), res2);
    expect(res2.statusCode).toBe(502);
    expect(down).toHaveBeenCalledTimes(1);
  });
});

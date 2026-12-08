// The request gate in api/_lib/guard.ts, with fake requests and responses.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guard, resetGuard } from '../../../api/_lib/guard';
import type { ApiRequest } from '../../../api/_lib/http';

interface FakeRes {
  statusCode: number;
  headers: Record<string, string | number>;
  body: string | undefined;
  setHeader(n: string, v: string | number): void;
  end(c?: string): void;
}

function fakeRes(): FakeRes {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(n, v) {
      this.headers[n.toLowerCase()] = v;
    },
    end(c) {
      this.body = c;
    },
  };
}

function req(over: Partial<ApiRequest> & { h?: Record<string, string> } = {}): ApiRequest {
  const { h, ...rest } = over;
  return {
    method: 'POST',
    headers: { host: 'plot.example', origin: 'https://plot.example', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4', ...h },
    body: { text: 'hello' },
    ...rest,
  };
}

const OPTS = { name: 'test', perHour: 3, maxBodyBytes: 200 };

function err(res: FakeRes) {
  return JSON.parse(res.body ?? '{}').error as { code: string; message: string };
}

// These requests carry X-Forwarded-For as Vercel sets it; off Vercel the header is not believed (security.test.ts).
beforeEach(() => {
  resetGuard();
  process.env.VERCEL = '1';
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.VERCEL;
  delete process.env.PLOT_AI_GLOBAL_PER_HOUR;
});

describe('guard', () => {
  it('lets a good request through with its body and address', async () => {
    const res = fakeRes();
    const out = await guard(req(), res, OPTS);
    expect(out).toEqual({ body: { text: 'hello' }, ip: '1.2.3.4' });
    expect(res.body).toBeUndefined();
  });

  it('parses a raw JSON string body (the dev server)', async () => {
    const out = await guard(req({ body: '{"a":1}' }), fakeRes(), OPTS);
    expect(out?.body).toEqual({ a: 1 });
  });

  it('refuses other methods with 405 and Allow', async () => {
    const res = fakeRes();
    expect(await guard(req({ method: 'GET' }), res, OPTS)).toBeNull();
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe('POST');
    expect(err(res).code).toBe('method_not_allowed');
  });

  it('refuses a body that is not JSON', async () => {
    const res = fakeRes();
    expect(await guard(req({ h: { 'content-type': 'text/plain' } }), res, OPTS)).toBeNull();
    expect(res.statusCode).toBe(415);
    const bad = fakeRes();
    expect(await guard(req({ body: '{oops' }), bad, OPTS)).toBeNull();
    expect(bad.statusCode).toBe(400);
    expect(err(bad).code).toBe('bad_json');
    const thrower = fakeRes();
    const r = req();
    Object.defineProperty(r, 'body', {
      get() {
        throw new Error('Invalid JSON');
      },
    });
    expect(await guard(r, thrower, OPTS)).toBeNull();
    expect(thrower.statusCode).toBe(400);
  });

  it('checks the origin', async () => {
    const other = fakeRes();
    expect(await guard(req({ h: { origin: 'https://evil.example' } }), other, OPTS)).toBeNull();
    expect(other.statusCode).toBe(403);
    expect(err(other).code).toBe('forbidden_origin');

    const none = fakeRes();
    const r = req();
    delete r.headers.origin;
    expect(await guard(r, none, OPTS)).toBeNull();
    expect(none.statusCode).toBe(403);

    const byReferer = req({ h: { referer: 'https://plot.example/#p=1' } });
    delete byReferer.headers.origin;
    expect(await guard(byReferer, fakeRes(), OPTS)).not.toBeNull();

    expect(await guard(req({ h: { origin: 'http://localhost:5302', host: 'localhost:5302' } }), fakeRes(), OPTS)).not.toBeNull();
    expect(await guard(req({ h: { origin: 'http://127.0.0.1:4173', host: '127.0.0.1:4173' } }), fakeRes(), OPTS)).not.toBeNull();
    // The local machine is not this site when the request went to a real host.
    expect(await guard(req({ h: { origin: 'http://127.0.0.1:4173' } }), fakeRes(), OPTS)).toBeNull();
    // A look-alike host is not the same host.
    expect(await guard(req({ h: { origin: 'https://plot.example.evil.com' } }), fakeRes(), OPTS)).toBeNull();
  });

  it('caps the body size, by header and by content', async () => {
    const declared = fakeRes();
    expect(await guard(req({ h: { 'content-length': '5000' } }), declared, OPTS)).toBeNull();
    expect(declared.statusCode).toBe(413);
    const actual = fakeRes();
    expect(await guard(req({ body: { text: 'x'.repeat(300) } }), actual, OPTS)).toBeNull();
    expect(actual.statusCode).toBe(413);
    expect(err(actual).code).toBe('too_large');
  });

  it('limits each address per hour, then lets it in again', async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 3; i++) expect(await guard(req(), fakeRes(), OPTS)).not.toBeNull();
    const res = fakeRes();
    expect(await guard(req(), res, OPTS)).toBeNull();
    expect(res.statusCode).toBe(429);
    expect(err(res).code).toBe('rate_limited');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    // Another address and another endpoint keep their own counts.
    expect(await guard(req({ h: { 'x-forwarded-for': '5.6.7.8, 10.0.0.1' } }), fakeRes(), OPTS)).not.toBeNull();
    expect(await guard(req(), fakeRes(), { ...OPTS, name: 'other' })).not.toBeNull();
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    expect(await guard(req(), fakeRes(), OPTS)).not.toBeNull();
  });

  it('caps the whole instance per hour', async () => {
    process.env.PLOT_AI_GLOBAL_PER_HOUR = '2';
    expect(await guard(req({ h: { 'x-forwarded-for': '1.1.1.1' } }), fakeRes(), OPTS)).not.toBeNull();
    expect(await guard(req({ h: { 'x-forwarded-for': '2.2.2.2' } }), fakeRes(), OPTS)).not.toBeNull();
    const res = fakeRes();
    expect(await guard(req({ h: { 'x-forwarded-for': '3.3.3.3' } }), res, OPTS)).toBeNull();
    expect(res.statusCode).toBe(429);
    expect(err(res).code).toBe('busy');
  });

  it('refusals do not count against the address', async () => {
    for (let i = 0; i < 5; i++) await guard(req({ method: 'GET' }), fakeRes(), OPTS);
    expect(await guard(req(), fakeRes(), OPTS)).not.toBeNull();
  });
});

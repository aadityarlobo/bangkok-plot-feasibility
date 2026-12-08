// The headers in vercel.json: the Content-Security-Policy still lets the page's one inline script run
// (its hash must change when the script does), the API is never cached, and only the microphone is allowed.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../', import.meta.url);
const vercel = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const headersFor = (source: string) => Object.fromEntries((vercel.headers.find((h) => h.source === source)?.headers ?? []).map((h) => [h.key, h.value]));

describe('vercel.json headers', () => {
  const all = headersFor('/(.*)');
  const csp = all['Content-Security-Policy'] ?? '';
  const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(name + ' ')) ?? '';

  it('has a strict policy: no inline or eval script, no plugins, no other frames', () => {
    expect(directive('default-src')).toBe("default-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'self'");
    expect(directive('connect-src')).toBe("connect-src 'self' https://tiles.openfreemap.org");
  });

  it("allows index.html's inline theme script by its hash", () => {
    const html = readFileSync(new URL('app/index.html', root), 'utf8');
    // The browser hashes the script after HTML's newline normalisation (CRLF becomes LF); so does this.
    const scripts = [...html.replace(/\r\n?/g, '\n').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBe(1);
    const hash = `'sha256-${createHash('sha256').update(scripts[0]).digest('base64')}'`;
    expect(directive('script-src')).toBe(`script-src 'self' ${hash}`);
  });

  it('never caches the API, and allows the microphone for this site only', () => {
    expect(headersFor('/api/(.*)')['Cache-Control']).toBe('no-store');
    expect(all['Permissions-Policy']).toContain('microphone=(self)');
    expect(all['Permissions-Policy']).toContain('camera=()');
  });
});

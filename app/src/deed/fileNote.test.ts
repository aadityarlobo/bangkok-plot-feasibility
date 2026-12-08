// Fault 5: the deed text says a PDF is sent whole (with hidden details such as its author) and a picture
// is redrawn, shrunk if large, without its hidden details. The second half is checked against the code
// that sends a picture: what goes out is the canvas's new JPEG, never the file's own bytes.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEED_FILE_NOTE, DeedEntry } from './DeedEntry';
import { readDeed } from './client';

const g = globalThis as unknown as Record<string, unknown>;
afterEach(() => {
  for (const k of ['window', 'document', 'createImageBitmap', 'FileReader', 'fetch']) delete g[k];
  vi.restoreAllMocks();
});

describe('the deed upload text', () => {
  it('says what is sent with a PDF and with a picture', () => {
    g.window = { matchMedia: () => ({ matches: false }) };
    const html = renderToStaticMarkup(createElement(DeedEntry, { ready: true }));
    expect(html).toContain(`<p class="field-hint">${DEED_FILE_NOTE}</p>`);
    expect(DEED_FILE_NOTE).toMatch(/^A PDF is sent whole/);
    expect(DEED_FILE_NOTE).toMatch(/A picture is redrawn first, shrunk if large, and loses its hidden details\.$/);
  });
});

describe('a picture as sent', () => {
  it('is a new JPEG drawn on a canvas, at most 1,568 px on its long side, not the file itself', async () => {
    const drawn: { w: number; h: number }[] = [];
    g.createImageBitmap = async () => ({ width: 4000, height: 3000, close() {} });
    g.document = {
      createElement: () => {
        const c = {
          width: 0,
          height: 0,
          getContext: () => ({ fillRect() {}, drawImage() {}, fillStyle: '' }),
          toBlob: (cb: (b: unknown) => void, type: string) => {
            drawn.push({ w: c.width, h: c.height });
            expect(type).toBe('image/jpeg');
            cb({ redrawn: true });
          },
        };
        return c;
      },
    };
    g.FileReader = class {
      result: string | null = null;
      onload: (() => void) | null = null;
      readAsDataURL(b: { redrawn?: boolean }) {
        this.result = `data:image/jpeg;base64,${b.redrawn ? 'REDRAWN' : 'ORIGINAL'}`;
        this.onload?.();
      }
    };
    const sent: { stage: string; data: string }[] = [];
    g.fetch = async (_: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { stage: string; data: string };
      sent.push(body);
      const reply = body.stage === 'page'
        ? { box: { left: 0.1, top: 0.1, right: 0.6, bottom: 0.6 }, area: null, scale: null, warnings: [] }
        : { corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], roadEdge: null, northTurnDeg: null, edgeLengthsM: null, scale: null, warnings: [] };
      return { ok: true, status: 200, json: async () => reply };
    };
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x' }));
    const file = { name: 'deed.jpg', type: 'image/jpeg', size: 9_000_000 } as unknown as File;
    await readDeed(file, new AbortController().signal);
    expect(sent.map((s) => s.data)).toEqual(['REDRAWN', 'REDRAWN']);
    expect(drawn.every((d) => Math.max(d.w, d.h) <= 1568)).toBe(true);
    expect(drawn[0]).toEqual({ w: 1568, h: 1176 });
  });
});

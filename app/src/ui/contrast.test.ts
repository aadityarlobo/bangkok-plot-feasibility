import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

// Text on glass must hold 4.5:1 over any part of the map. The glass is translucent, so each pair is
// checked with the glass composited over the lightest and the darkest colour the map can show.

type RGB = [number, number, number];

function block(selector: string): Map<string, string> {
  const start = tokensCss.indexOf(`${selector} {`);
  const body = tokensCss.slice(tokensCss.indexOf('{', start) + 1, tokensCss.indexOf('}', start));
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out.set(m[1], m[2].trim());
  return out;
}

function parse(v: string): { rgb: RGB; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (!rgba) throw new Error(`cannot parse ${v}`);
  return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], a: Number(rgba[4]) };
}

function over(top: { rgb: RGB; a: number }, under: RGB): RGB {
  return top.rgb.map((c, i) => c * top.a + under[i] * (1 - top.a)) as RGB;
}

function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = block(":root[data-theme='light']");
const dark = block(":root[data-theme='dark']");
const TEXT = ['--ink', '--ink-muted', '--rule-setback-text', '--rule-height-text', '--rule-area-text', '--rule-open-text', '--edge-road-text', '--fail-text'];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

describe('text contrast on glass', () => {
  for (const [name, theme] of [['light', light], ['dark', dark]] as const) {
    for (const backdrop of [WHITE, BLACK]) {
      const glass = over(parse(theme.get('--glass-bg') ?? ''), backdrop);
      for (const token of TEXT) {
        it(`${name} ${token} over glass on ${backdrop === WHITE ? 'white' : 'black'}`, () => {
          expect(ratio(parse(theme.get(token) ?? '').rgb, glass)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
    it(`${name} text on the solid fallback and on the accent`, () => {
      const solid = parse(theme.get('--glass-bg-solid') ?? '').rgb;
      for (const token of TEXT) expect(ratio(parse(theme.get(token) ?? '').rgb, solid)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(parse(theme.get('--accent-ink') ?? '').rgb, parse(theme.get('--accent') ?? '').rgb)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

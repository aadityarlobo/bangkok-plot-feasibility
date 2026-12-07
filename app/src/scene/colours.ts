// The map reads its colours from the same CSS variables as the panels (src/ui/tokens.css),
// so a palette or theme change needs no code change here. The scene's own tones (the building's floor
// edges and window bands, the allowed space, the compared design, the ground) have defaults here per
// theme; a variable of the same name in tokens.css overrides them.

import type { Theme } from '../state/theme';

export const COLOUR_TOKENS = [
  '--accent',
  '--rule-setback',
  '--rule-height',
  '--rule-area',
  '--rule-open',
  '--map-setback',
  '--map-road',
  '--edge-road',
  '--edge-neighbour',
  '--edge-waterway',
  '--fail',
  '--ink',
  '--map-ground',
  '--road-surface',
  '--zone-outline',
  '--context-building',
  '--context-building-unknown',
  '--context-building-tall',
  '--envelope',
  '--envelope-edge',
  '--floor-a',
  '--floor-b',
  '--floor-edge',
  '--ghost-outline',
  '--compare-edge',
  '--design-edge',
  '--crossing-outline',
  '--planted',
  '--fire-lane',
  '--map-label',
  '--map-label-halo',
  '--station',
] as const;

/** Tones only the 3D scene uses, with a default per theme. */
export const SCENE_TONES = {
  // The selected design (pale yellow, tied to the selected card's yellow).
  '--scene-roof': ['#faecb8', '#d9c274'],
  '--scene-wall': ['#f3dc8c', '#cdb35e'],
  '--scene-glass': ['#b9aa77', '#8c7c40'],
  '--scene-roof-plant': ['#e4d297', '#b5a052'],
  '--scene-parking': ['#cfc9b8', '#77725f'],
  '--scene-podium': ['#d9c27a', '#a8954f'],
  '--scene-design-edge': ['#4a3a0c', '#2a2106'],
  // The compared design: neutral cool.
  '--scene-compare': ['#9db6d3', '#6f8eb3'],
  '--scene-compare-edge': ['#2f6aa8', '#8cc0f5'],
  // The allowed space: neutral, faces tinted, edges crisp.
  '--scene-space': ['#6a7080', '#c9ced8'],
  '--scene-space-edge': ['#262a31', '#eef0f3'],
  // The design's ground.
  '--scene-open': ['#e9e7e0', '#232322'],
  '--scene-planted': ['#b5d6a3', '#2d5129'],
  '--scene-tree': ['#7aab68', '#467f3f'],
  '--scene-trunk': ['#8d7b62', '#5c503f'],
  '--scene-paving': ['#d2cec6', '#45433f'],
} as const satisfies Record<string, readonly [string, string]>;

export type SceneTone = keyof typeof SCENE_TONES;
export type ColourToken = (typeof COLOUR_TOKENS)[number] | SceneTone;
export type Palette = Record<ColourToken, string>;

const ALL_TOKENS = [...COLOUR_TOKENS, ...(Object.keys(SCENE_TONES) as SceneTone[])] as ColourToken[];

const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** Current value of every colour token on the document root. */
export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const dark = currentTheme() === 'dark' ? 1 : 0;
  const out = {} as Palette;
  for (const t of ALL_TOKENS) {
    const v = style.getPropertyValue(t).trim();
    out[t] = v || (t in SCENE_TONES ? SCENE_TONES[t as SceneTone][dark] : '#808080');
  }
  return out;
}

/** True for a token name (a CSS variable), false for a colour. */
export const isToken = (s: string): s is ColourToken => s.startsWith('--');

/** Parses #rgb, #rrggbb and rgb()/rgba() into 0..1 floats. */
export function parseColour(css: string, alpha = 1): [number, number, number, number] {
  const s = css.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    const n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
  }
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(s);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, (m[4] === undefined ? 1 : Number(m[4])) * alpha];
  return [0.5, 0.5, 0.5, alpha];
}

/** A colour between two, `t` from 0 (a) to 1 (b), as rgba(). */
export function mixColour(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const x = parseColour(a);
  const y = parseColour(b);
  const c = (i: number) => Math.round((x[i] + (y[i] - x[i]) * t) * 255);
  const al = x[3] + (y[3] - x[3]) * t;
  return `rgba(${c(0)}, ${c(1)}, ${c(2)}, ${Math.round(al * 1000) / 1000})`;
}

/** Every token's colour between two palettes. */
export function mixPalette(a: Palette, b: Palette, t: number): Palette {
  if (t >= 1) return b;
  const out = {} as Palette;
  for (const k of Object.keys(b) as ColourToken[]) out[k] = mixColour(a[k] ?? b[k], b[k], t);
  return out;
}

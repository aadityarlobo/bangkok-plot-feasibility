// The base map for both themes in one style, so the theme switch never reloads the map. The light and the
// dark OpenFreeMap styles share their sources, sprite and glyphs; their layers are merged (the dark ones
// prefixed) and the theme not in use is drawn at opacity 0. Switching fades one set out and the other in
// with the style's own transitions. Labels are switched by visibility instead, so hidden labels never take
// part in label placement.

import type { LayerSpecification, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import type { Theme } from '../state/theme';

export const STYLE_URLS: Record<Theme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/** Basemap layers that would duplicate the site data: its buildings and its road names. */
const HIDDEN_SOURCE_LAYERS = new Set(['building', 'transportation_name']);
/** Basemap place and water names stop at street level, where they would sit on the result. */
const BASEMAP_LABEL_MAXZOOM = 15.5;
const DARK_PREFIX = 'dark:';
export const BACKGROUND = 'basemap-background';

/** setPaintProperty for a property named at run time (including the "-transition" ones). */
export function setPaint(map: MlMap, id: string, prop: string, value: unknown): void {
  (map.setPaintProperty as (this: MlMap, id: string, prop: string, value: unknown) => MlMap).call(map, id, prop, value);
}

/** The opacity paint properties of each layer type. */
const OPACITY: Partial<Record<LayerSpecification['type'], string[]>> = {
  fill: ['fill-opacity'],
  line: ['line-opacity'],
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  'fill-extrusion': ['fill-extrusion-opacity'],
  raster: ['raster-opacity'],
};

interface Entry {
  id: string;
  theme: Theme;
  type: LayerSpecification['type'];
  /** Each opacity property's value in the source style (undefined: the default, 1). */
  opacity: Record<string, unknown>;
}

export interface Basemap {
  style: StyleSpecification;
  entries: Entry[];
}

const trimLayer = (l: LayerSpecification): LayerSpecification | null => {
  if ('source-layer' in l && l['source-layer'] && HIDDEN_SOURCE_LAYERS.has(l['source-layer'])) return null;
  if (l.type === 'symbol') return { ...l, maxzoom: Math.min(l.maxzoom ?? 24, BASEMAP_LABEL_MAXZOOM) };
  return l;
};

/**
 * One style holding both themes. Order: the background; the light and then the dark ground layers; the
 * light and then the dark labels, so the app's own layers can go between ground and labels.
 */
export function mergeStyles(light: StyleSpecification, dark: StyleSpecification, theme: Theme, ground: string, fade: number): Basemap {
  const entries: Entry[] = [];
  const ground_: LayerSpecification[] = [];
  const labels: LayerSpecification[] = [];
  const transition = { duration: fade, delay: 0 };
  for (const [t, style] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    for (const raw of style.layers) {
      if (raw.type === 'background') continue;
      const l = trimLayer(raw);
      if (!l) continue;
      const id = t === 'dark' ? DARK_PREFIX + l.id : l.id;
      const shown = t === theme;
      const paint = { ...((l as { paint?: Record<string, unknown> }).paint ?? {}) };
      const opacity: Record<string, unknown> = {};
      for (const p of OPACITY[l.type] ?? []) {
        opacity[p] = paint[p];
        if (!shown) paint[p] = 0;
        paint[`${p}-transition`] = transition;
      }
      const layer = { ...l, id, paint } as LayerSpecification;
      if (l.type === 'symbol') {
        (layer as { layout?: Record<string, unknown> }).layout = { ...(l.layout ?? {}), visibility: shown && l.layout?.visibility !== 'none' ? 'visible' : 'none' };
      }
      entries.push({ id, theme: t, type: l.type, opacity });
      (l.type === 'symbol' ? labels : ground_).push(layer);
    }
  }
  const background: LayerSpecification = { id: BACKGROUND, type: 'background', paint: { 'background-color': ground, 'background-color-transition': transition } };
  return {
    style: { ...light, transition: { duration: 0, delay: 0 }, layers: [background, ...ground_, ...labels] },
    entries,
  };
}

/** Shows one theme's base map and hides the other's, fading over the layers' transitions. */
export function showTheme(map: MlMap, base: Basemap, theme: Theme, ground: string): void {
  for (const e of base.entries) {
    if (!map.getLayer(e.id)) continue;
    const shown = e.theme === theme;
    if (e.type === 'symbol') {
      map.setLayoutProperty(e.id, 'visibility', shown ? 'visible' : 'none');
      continue;
    }
    for (const [p, v] of Object.entries(e.opacity)) {
      setPaint(map, e.id, p, shown ? (v === undefined ? 1 : v) : 0);
    }
  }
  if (map.getLayer(BACKGROUND)) map.setPaintProperty(BACKGROUND, 'background-color', ground);
}

/**
 * Draws the hidden theme's layers once at an invisible opacity, so MapLibre compiles their shaders now
 * rather than in the first frames of a theme change.
 */
export function warmUp(map: MlMap, base: Basemap, theme: Theme, current: () => Theme): void {
  const hidden = base.entries.filter((e) => e.theme !== theme && e.type !== 'symbol' && map.getLayer(e.id));
  const set = (v: number | null) => {
    for (const e of hidden) {
      for (const [p, orig] of Object.entries(e.opacity)) {
        setPaint(map, e.id, `${p}-transition`, { duration: 0, delay: 0 });
        setPaint(map, e.id, p, v === null ? 0 : typeof orig === 'number' ? Math.min(orig, v) : v);
      }
    }
  };
  set(0.002);
  map.once('render', () => {
    // Only undo it if the theme has not changed meanwhile.
    if (current() === theme) set(null);
  });
}

/** The style transitions' length, for a theme change and for reduced motion. */
export function setFade(map: MlMap, base: Basemap, fade: number): void {
  const t = { duration: fade, delay: 0 };
  for (const e of base.entries) {
    if (!map.getLayer(e.id)) continue;
    for (const p of Object.keys(e.opacity)) setPaint(map, e.id, `${p}-transition`, t);
  }
  if (map.getLayer(BACKGROUND)) map.setPaintProperty(BACKGROUND, 'background-color-transition', t);
}

/** Fetches both base map styles. */
export async function loadBasemaps(): Promise<{ light: StyleSpecification; dark: StyleSpecification }> {
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`style ${r.status}`);
    return (await r.json()) as StyleSpecification;
  };
  const [light, dark] = await Promise.all([get(STYLE_URLS.light), get(STYLE_URLS.dark)]);
  return { light, dark };
}

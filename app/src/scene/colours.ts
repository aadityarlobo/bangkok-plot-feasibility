// The map reads its colours from the same CSS variables as the panels (src/ui/tokens.css),
// so a palette or theme change needs no code change here.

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

export type ColourToken = (typeof COLOUR_TOKENS)[number];
export type Palette = Record<ColourToken, string>;

/** Current value of every colour token on the document root. */
export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const out = {} as Palette;
  for (const t of COLOUR_TOKENS) out[t] = style.getPropertyValue(t).trim() || '#808080';
  return out;
}

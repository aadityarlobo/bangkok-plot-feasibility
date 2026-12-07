import { describe, expect, it } from 'vitest';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { BACKGROUND, mergeStyles } from './basemap';
import { mixColour, mixPalette, parseColour } from './colours';

const style = (layers: LayerSpecification[]): StyleSpecification => ({ version: 8, sources: { s: { type: 'vector', url: 'x' } }, layers });
const light = style([
  { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
  { id: 'water', type: 'fill', source: 's', 'source-layer': 'water', paint: { 'fill-color': '#abc', 'fill-opacity': 0.8 } },
  { id: 'building', type: 'fill', source: 's', 'source-layer': 'building', paint: { 'fill-color': '#ccc' } },
  { id: 'place', type: 'symbol', source: 's', 'source-layer': 'place', layout: { 'text-field': 'x' } },
]);
const dark = style([
  { id: 'background', type: 'background', paint: { 'background-color': '#000' } },
  { id: 'water', type: 'fill', source: 's', 'source-layer': 'water', paint: { 'fill-color': '#123' } },
  { id: 'road', type: 'line', source: 's', 'source-layer': 'transportation', paint: { 'line-color': '#333' } },
  { id: 'place', type: 'symbol', source: 's', 'source-layer': 'place', layout: { 'text-field': 'x' } },
]);

describe('both base maps in one style', () => {
  const { style: merged, entries } = mergeStyles(light, dark, 'light', '#f3f2ee', 240);
  const ids = merged.layers.map((l) => l.id);

  it('keeps one background, then all ground layers, then all labels, and drops the site duplicates', () => {
    expect(ids).toEqual([BACKGROUND, 'water', 'dark:water', 'dark:road', 'place', 'dark:place']);
    expect(merged.transition).toEqual({ duration: 0, delay: 0 });
  });

  it('draws the other theme at opacity 0 and keeps each layer its own opacity to fade back to', () => {
    const paint = (id: string) => (merged.layers.find((l) => l.id === id) as { paint: Record<string, unknown> }).paint;
    expect(paint('water')['fill-opacity']).toBe(0.8);
    expect(paint('dark:water')['fill-opacity']).toBe(0);
    expect(paint('dark:road')['line-opacity-transition']).toEqual({ duration: 240, delay: 0 });
    expect(entries.find((e) => e.id === 'water')?.opacity['fill-opacity']).toBe(0.8);
    const layout = (id: string) => (merged.layers.find((l) => l.id === id) as { layout: Record<string, unknown> }).layout;
    expect(layout('place').visibility).toBe('visible');
    expect(layout('dark:place').visibility).toBe('none');
  });
});

describe('colour steps for the theme change', () => {
  it('mixes two colours, ends exact', () => {
    expect(mixColour('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColour('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(parseColour(mixColour('#000000', '#ffffff', 0.5)).slice(0, 3).map((x) => Math.round(x * 255))).toEqual([128, 128, 128]);
    expect(mixPalette({ '--ink': '#000' } as never, { '--ink': '#fff' } as never, 1)).toEqual({ '--ink': '#fff' });
  });
});

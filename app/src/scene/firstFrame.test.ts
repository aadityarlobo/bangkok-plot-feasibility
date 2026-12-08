// Fault 3: until the map has drawn its first frame, a cover in the theme's ground colour with "Loading the
// map" stands in for it, so a phone never shows the black canvas. Then it fades (at once with reduced motion).

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COVER_FADE_MS, whenFirstFrame, type FirstFrameSource } from './firstFrame';
import { MapCover } from './MapCover';

const css = readFileSync(new URL('../ui/map.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const base = readFileSync(new URL('../ui/base.css', import.meta.url), 'utf8');
const view = readFileSync(new URL('./MapView.tsx', import.meta.url), 'utf8');
function rule(selector: string): string {
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]).join('\n');
}

class FakeMap implements FirstFrameSource {
  drawn = false;
  private listeners = new Set<() => void>();
  loaded() {
    return this.drawn;
  }
  once(_: 'load', l: () => void) {
    this.listeners.add(l);
  }
  off(_: 'load', l: () => void) {
    this.listeners.delete(l);
  }
  draw() {
    this.drawn = true;
    for (const l of this.listeners) l();
    this.listeners.clear();
  }
}

describe('the map before its first frame', () => {
  it('waits for the first drawn frame, and not a moment before', () => {
    const map = new FakeMap();
    let done = 0;
    whenFirstFrame(map, () => done++);
    expect(done).toBe(0);
    map.draw();
    expect(done).toBe(1);
  });

  it('is done at once when the map has already drawn, and can be cancelled', () => {
    const map = new FakeMap();
    map.drawn = true;
    let done = 0;
    whenFirstFrame(map, () => done++);
    expect(done).toBe(1);
    const late = new FakeMap();
    whenFirstFrame(late, () => done++)();
    late.draw();
    expect(done).toBe(1);
  });

  it('is covered by the ground colour of the theme, with the words in the middle', () => {
    const html = renderToStaticMarkup(createElement(MapCover, { fading: false }));
    expect(html).toContain('Loading the map');
    expect(html).toContain('role="status"');
    const cover = rule('.app > .map-cover');
    expect(cover).toMatch(/background:\s*var\(--map-ground\);/);
    expect(cover).toMatch(/inset:\s*0;/);
    expect(cover).toMatch(/place-items:\s*center;/);
    expect(cover).toMatch(/pointer-events:\s*none;/);
  });

  it('fades out once drawn, at once under reduced motion', () => {
    expect(renderToStaticMarkup(createElement(MapCover, { fading: true }))).not.toContain('Loading the map');
    expect(rule('.map-cover.is-fading')).toMatch(/opacity:\s*0;/);
    expect(rule('.app > .map-cover')).toContain(`transition: opacity ${COVER_FADE_MS}ms`);
    expect(base).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition: none !important/);
  });

  it('is part of the map view', () => {
    expect(view).toMatch(/whenFirstFrame\(map,/);
    expect(view).toMatch(/<MapCover /);
  });
});

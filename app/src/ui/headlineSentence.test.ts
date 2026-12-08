// Fault 2: the sentence under the headline figures is never cut with an ellipsis. It wraps; past three
// lines, three whole lines show and a More button (aria-expanded, a 44 px target) opens the rest.

import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SentenceView } from './Headline';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./results.css', import.meta.url), 'utf8');

/** The declarations of every rule whose selector list names `selector` exactly. */
function rule(selector: string): string {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1].split(',').some((s: string) => s.trim() === selector)) out.push(m[2]);
  }
  return out.join('\n');
}

const text = 'The floor area ratio limits this design: a much longer sentence than three lines at the phone width, kept whole.';

const view = (long: boolean, open: boolean) => createElement(SentenceView, { text, long, open, onToggle: () => {}, id: 's' });

describe('the sentence under the headline figures', () => {
  it('is never clamped or given an ellipsis', () => {
    for (const sel of ['.headline-sentence', '.headline-sentence.is-folded']) {
      expect(rule(sel)).not.toMatch(/line-clamp|text-overflow|ellipsis|nowrap/);
    }
    expect(rule('.headline-sentence')).not.toMatch(/overflow:\s*hidden|max-height/);
  });

  it('folds to three whole lines only when it is longer', () => {
    expect(rule('.headline-sentence.is-folded')).toMatch(/max-height:\s*calc\(3 \* 1\.4em\)/);
    expect(rule('.headline-sentence')).toMatch(/line-height:\s*1\.4;/);
  });

  it('a short sentence shows whole, with no More button', () => {
    const html = renderToStaticMarkup(view(false, false));
    expect(html).toContain(text);
    expect(html).not.toContain('is-folded');
    expect(html).not.toContain('<button');
  });

  it('a long sentence is all in the page, folded, with More reachable by keyboard', () => {
    const html = renderToStaticMarkup(view(true, false));
    expect(html).toContain(text);
    expect(html).toContain('is-folded');
    expect(html).toMatch(/<button type="button" class="button [^"]*" aria-expanded="false" aria-controls="s">More<\/button>/);
  });

  it('opened, it shows the rest and says so', () => {
    const html = renderToStaticMarkup(view(true, true));
    expect(html).not.toContain('is-folded');
    expect(html).toMatch(/aria-expanded="true"[^>]*>Less</);
  });
});

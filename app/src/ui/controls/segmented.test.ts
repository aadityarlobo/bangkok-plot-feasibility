import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Segmented } from './Segmented';

const options = [
  { value: 'floor', label: 'Most floor area' },
  { value: 'sellable', label: 'Most sellable area' },
];
const render = (hint: string | undefined) => renderToStaticMarkup(createElement(Segmented<string>, { legend: 'Aim for', value: hint ? 'sellable' : 'floor', options, onChange: () => {}, hint, reserve: 'The longest hint.' }));
// The slot with its reserved line, with the shown hint (if any) removed: the same either way.
const slot = (html: string) => html.replace(/<p class="field-hint">[^<]*<\/p>/, '').match(/<div class="hint-slot">.*<\/div>/)?.[0];

describe('a choice whose hint comes and goes', () => {
  it('keeps the space of its longest hint, so nothing below moves', () => {
    const without = render(undefined);
    const withHint = render('The longest hint.');
    expect(without).toContain('<p class="field-hint hint-reserve" aria-hidden="true">The longest hint.</p>');
    expect(slot(without)).toBeDefined();
    expect(slot(withHint)).toBe(slot(without));
    expect(withHint).toContain('<p class="field-hint">The longest hint.</p>');
  });
});

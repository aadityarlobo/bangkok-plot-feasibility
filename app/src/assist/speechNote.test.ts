// Fault 4: the bar says, by the microphone, that the browser sends speech to its own service, before the
// first use and whenever it listens afterwards. The owner's wording names Chrome and Google (8 Dec), since that
// is where the speech goes in the browser most people will use.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AssistBar } from './AssistBar';
import { showSpeechNote, SPEECH_NOTE, speechUsed } from './speech';

const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;

beforeEach(() => {
  store.clear();
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  g.webkitSpeechRecognition = class {};
});
afterEach(() => {
  delete g.localStorage;
  delete g.webkitSpeechRecognition;
});

/** The note as static markup writes it (the apostrophe is escaped). */
const NOTE_HTML = SPEECH_NOTE.replace(/'/g, '&#x27;');

// The bar opens from its round button; the note is read in the open bar.
const bar = (initialOpen = true) => renderToStaticMarkup(createElement(AssistBar, { bundle: null, layout: 'wide', theme: 'light', sheetFull: false, initialOpen }));

describe('the folded bar', () => {
  it('is one round button that opens the bar, named with its key', () => {
    const html = bar(false);
    expect(html).toContain('class="assist-fab glass"');
    expect(html).toContain('aria-label="Say or type a change (/)"');
    expect(html).not.toContain('assist-input');
  });
});

describe('the note by the microphone', () => {
  it('says plainly where speech goes in Chrome', () => {
    expect(SPEECH_NOTE).toBe("In Chrome, speech is turned into words by Google's service. Typing sends nothing to it.");
    expect(SPEECH_NOTE).toMatch(/^In Chrome, .*Google's service\./);
  });

  it('shows before the first use, and describes the microphone', () => {
    const html = bar();
    expect(html).toContain(NOTE_HTML);
    const note = /<p id="([^"]+)" class="assist-note"( hidden="")?>/.exec(html);
    expect(note?.[2]).toBeUndefined();
    expect(html).toContain(`aria-describedby="${note?.[1]}"`);
  });

  it('after the first use is hidden until the microphone listens, and still describes it', () => {
    store.set('plot-speech-used', '1');
    expect(speechUsed()).toBe(true);
    const html = bar();
    expect(html).toMatch(/class="assist-note" hidden="">/);
    expect(html).toContain(NOTE_HTML);
    expect(showSpeechNote(true, true)).toBe(true);
    expect(showSpeechNote(true, false)).toBe(false);
    expect(showSpeechNote(false, false)).toBe(true);
  });

  it('is not there when the browser cannot hear', () => {
    delete g.webkitSpeechRecognition;
    expect(bar()).not.toContain(NOTE_HTML);
  });
});

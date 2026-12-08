// Fault 4: the bar says, by the microphone, that the browser sends speech to its own service, before the
// first use and whenever it listens afterwards. No company is named.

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

const bar = () => renderToStaticMarkup(createElement(AssistBar, { bundle: null, layout: 'wide', theme: 'light', sheetFull: false }));

describe('the note by the microphone', () => {
  it('says plainly where speech goes, naming no company', () => {
    expect(SPEECH_NOTE).toBe('Your browser sends speech to its own service to turn it into words. Typing sends nothing to it.');
    expect(SPEECH_NOTE).not.toMatch(/Google|Apple|Microsoft|Chrome|Safari|Edge/);
  });

  it('shows before the first use, and describes the microphone', () => {
    const html = bar();
    expect(html).toContain(SPEECH_NOTE);
    const note = /<p id="([^"]+)" class="assist-note"( hidden="")?>/.exec(html);
    expect(note?.[2]).toBeUndefined();
    expect(html).toContain(`aria-describedby="${note?.[1]}"`);
  });

  it('after the first use is hidden until the microphone listens, and still describes it', () => {
    store.set('plot-speech-used', '1');
    expect(speechUsed()).toBe(true);
    const html = bar();
    expect(html).toMatch(/class="assist-note" hidden="">/);
    expect(html).toContain(SPEECH_NOTE);
    expect(showSpeechNote(true, true)).toBe(true);
    expect(showSpeechNote(true, false)).toBe(false);
    expect(showSpeechNote(false, false)).toBe(true);
  });

  it('is not there when the browser cannot hear', () => {
    delete g.webkitSpeechRecognition;
    expect(bar()).not.toContain(SPEECH_NOTE);
  });
});

// Plain messages for each way the browser's speech recogniser can fail.
import { describe, expect, it } from 'vitest';
import { speechError, speechSupported } from './speech';

describe('speech', () => {
  it('explains a refused microphone in plain words and offers typing', () => {
    expect(speechError('not-allowed')).toBe('The microphone is blocked. Allow it for this site in the browser, or type instead.');
    expect(speechError('service-not-allowed')).toMatch(/blocked/);
    expect(speechError('no-speech')).toMatch(/Nothing was heard/);
    expect(speechError('aborted')).toBeNull();
    expect(speechError('something-new')).toMatch(/type instead/);
  });

  it('reports no recogniser where the browser has none (the microphone is then hidden)', () => {
    expect(speechSupported()).toBe(false);
  });
});

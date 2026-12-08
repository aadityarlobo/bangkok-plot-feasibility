// The browser's own speech recognition. Where it is missing the microphone is hidden and typing works
// as before. The words go from the browser's recogniser into the text field; no audio reaches our server.
// The recogniser itself may send the audio to the browser maker's own service (Chrome does), so the bar
// says so by the microphone: before the first use, and again whenever it listens.

import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechLang = 'en-US' | 'th-TH';

interface Alternative {
  transcript: string;
}
interface Result {
  isFinal: boolean;
  0: Alternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: Result };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = (): boolean => ctor() !== null;

/**
 * Where speech goes. No company is named: which service a browser uses cannot be told for certain from the
 * page (browsers share one engine and one name for the recogniser).
 */
export const SPEECH_NOTE = 'Your browser sends speech to its own service to turn it into words. Typing sends nothing to it.';

const USED_KEY = 'plot-speech-used';

/** The microphone has been used on this device before. */
export function speechUsed(): boolean {
  try {
    return globalThis.localStorage?.getItem(USED_KEY) === '1';
  } catch {
    return false;
  }
}

function markSpeechUsed(): void {
  try {
    globalThis.localStorage?.setItem(USED_KEY, '1');
  } catch {
    // Storage can be blocked; the note then shows until the first use on each visit.
  }
}

/** The note by the microphone shows before its first use and whenever it is listening. */
export function showSpeechNote(used: boolean, listening: boolean): boolean {
  return !used || listening;
}

/** A plain sentence for each way speech can fail, or null when there is nothing to say. */
export function speechError(code: string): string | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'The microphone is blocked. Allow it for this site in the browser, or type instead.';
    case 'audio-capture':
      return 'No microphone found. Type instead.';
    case 'no-speech':
      return 'Nothing was heard. Try again, closer to the microphone.';
    case 'network':
      return 'Speech needs a connection. Type instead.';
    case 'language-not-supported':
      return 'This browser cannot hear that language. Type instead.';
    case 'aborted':
      return null;
    default:
      return 'Speech stopped. Try again or type instead.';
  }
}

/**
 * Listens once. `onText` gets the words as they come (final false) and once more when speech ends
 * (final true, with all the words heard).
 */
export function useSpeech(lang: SpeechLang, onText: (text: string, final: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  }, [onText]);

  useEffect(() => () => rec.current?.abort(), []);

  const start = useCallback(() => {
    const C = ctor();
    if (!C) return;
    rec.current?.abort();
    const r = new C();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let heard = '';
    r.onresult = (e) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard = text.trim();
      cb.current(heard, false);
    };
    r.onerror = (e) => setError(speechError(e.error));
    r.onend = () => {
      setListening(false);
      rec.current = null;
      if (heard) cb.current(heard, true);
    };
    setError(null);
    rec.current = r;
    try {
      r.start();
      setListening(true);
      markSpeechUsed();
    } catch {
      setError('Speech could not start. Type instead.');
    }
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { listening, error, start, stop, clearError: () => setError(null) };
}

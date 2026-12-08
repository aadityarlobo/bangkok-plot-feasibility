// "Say it or type it": one bar over the map. Speak (the browser's own recogniser) or type a change or a
// question; the tool sets its inputs and answers from what is on screen. What was done comes back as
// short lines, each with Undo, and a short answer when one was asked. Text only, never HTML.

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { SiteBundle } from '../data/load';
import type { Theme } from '../state/theme';
import { useCaseStore } from '../state/store';
import { useResultsStore } from '../state/results';
import { useSiteNotes } from '../ui/useSiteNotes';
import type { Layout } from '../ui/useLayout';
import { AlertIcon, ChatIcon, CheckIcon, CrossIcon, InfoIcon, MicIcon, SendIcon, StopIcon, UndoIcon } from '../ui/icons';
import { showSpeechNote, SPEECH_NOTE, speechSupported, speechUsed, useSpeech, type SpeechLang } from './speech';
import { MAX_TEXT, useAssistStore } from './state';
import type { Line } from './apply';
import './assist.css';

/** Phone: how far up the on-screen keyboard pushes the bar, px; 0 when there is no keyboard. */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) {
      setInset(0);
      return;
    }
    const update = () => {
      const covered = window.innerHeight - (vv.height + vv.offsetTop);
      setInset(covered > 80 ? Math.round(covered) : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return inset;
}

function LineRow({ line }: { line: Line }) {
  // Re-read on every store change so Undo goes once its step is no longer the latest.
  useCaseStore((s) => s.past);
  useCaseStore((s) => s.inputs);
  useCaseStore((s) => s.dimension);
  useCaseStore((s) => s.theme);
  useResultsStore((s) => s.selected);
  useResultsStore((s) => s.compare);
  const [undone, setUndone] = useState(false);
  const can = !undone && !!line.undo && (line.canUndo?.() ?? true);
  return (
    <li className={`assist-line is-${line.kind}`}>
      {line.kind === 'done' ? <CheckIcon /> : <InfoIcon />}
      <span className="assist-line-text">{undone ? `Undone: ${line.text.charAt(0).toLowerCase()}${line.text.slice(1)}` : line.text}</span>
      {can ? (
        <button
          type="button"
          className="button is-quiet is-small assist-undo"
          onClick={() => {
            line.undo?.();
            setUndone(true);
          }}
        >
          <UndoIcon />
          Undo
        </button>
      ) : null}
    </li>
  );
}

export function AssistBar({ bundle, layout, theme, sheetFull, initialOpen = false }: { bundle: SiteBundle | null; layout: Layout; theme: Theme; sheetFull: boolean; initialOpen?: boolean }) {
  const [text, setText] = useState('');
  const [lang, setLang] = useState<SpeechLang>('en-US');
  const [focused, setFocused] = useState(false);
  // Folded to a round button until pressed (or `/`), so the bar does not cover the map.
  const [open, setOpen] = useState(initialOpen);
  const inputRef = useRef<HTMLInputElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const status = useAssistStore((s) => s.status);
  const asked = useAssistStore((s) => s.asked);
  const lines = useAssistStore((s) => s.lines);
  const reply = useAssistStore((s) => s.reply);
  const error = useAssistStore((s) => s.error);
  const drawing = useCaseStore((s) => s.drawing);
  const siteNotes = useSiteNotes(bundle);
  const notesRef = useRef<string[]>([]);
  notesRef.current = siteNotes.map((n) => n.message);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const inputId = useId();
  const outId = useId();
  const canSpeak = useState(speechSupported)[0];
  const noteId = useId();
  // Read once per visit: after the first use the note still shows whenever the microphone listens.
  const [usedBefore] = useState(speechUsed);
  const phone = layout === 'phone';
  const inset = useKeyboardInset(phone && focused);

  // Frontage and depth waiting for a plot from the road: applied when the plot arrives.
  useEffect(
    () =>
      useCaseStore.subscribe((s, prev) => {
        if (s.drawing !== prev.drawing || s.plotSerial !== prev.plotSerial) useAssistStore.getState().settlePending();
      }),
    [],
  );

  const submit = useCallback((t: string) => {
    if (!t.trim()) return;
    void useAssistStore.getState().send(t, { siteNotes: notesRef.current, themeShown: themeRef.current });
    setText('');
  }, []);

  const onTranscript = useCallback(
    (t: string, final: boolean) => {
      setText(t.slice(0, MAX_TEXT));
      if (final) submit(t);
    },
    [submit],
  );
  const speech = useSpeech(lang, onTranscript);

  // Development only: lets the screen checks feed words as if they were spoken.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as {
      __plotAssistTranscript?: (t: string, final: boolean) => void;
    };
    w.__plotAssistTranscript = onTranscript;
    return () => {
      delete w.__plotAssistTranscript;
    };
  }, [onTranscript]);

  // `/` opens the bar from anywhere but a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (phone && (drawing || sheetFull)) return null;

  const hasAnything = status === 'sending' || asked !== null || error !== null || speech.error !== null || speech.listening;
  if (!open && !hasAnything) {
    return (
      <button ref={fabRef} type="button" className="assist-fab glass" onClick={() => setOpen(true)} aria-label="Say or type a change (/)" title="Say or type a change (/)">
        <ChatIcon />
      </button>
    );
  }
  const close = () => {
    if (speech.listening) speech.stop();
    useAssistStore.getState().dismiss();
    speech.clearError();
    setOpen(false);
    window.setTimeout(() => fabRef.current?.focus(), 0);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (speech.listening) speech.stop();
    submit(text);
  };
  const hasOutput = status === 'sending' || asked !== null || error !== null || speech.error !== null;
  const style = inset ? { position: 'fixed' as const, bottom: `${inset + 8}px` } : undefined;

  return (
    <section
      className={`assist glass${inset ? ' is-raised' : ''}`}
      style={style}
      aria-label="Say it or type it"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
    >
      {hasOutput ? (
        <div className="assist-out" id={outId}>
          <div className="assist-out-head">
            <p className="assist-asked">{asked ?? ''}</p>
            <button
              type="button"
              className="icon-button assist-close"
              aria-label="Close the answer"
              title="Close"
              onClick={() => {
                useAssistStore.getState().dismiss();
                speech.clearError();
              }}
            >
              <CrossIcon />
            </button>
          </div>
          <div aria-live="polite" className="assist-live">
            {status === 'sending' ? <p className="assist-status">Working on it</p> : null}
            {status !== 'sending' && lines.length ? (
              <ul className="assist-lines" aria-label="What was done">
                {lines.map((l, i) => (
                  <LineRow key={`${asked}-${i}`} line={l} />
                ))}
              </ul>
            ) : null}
            {status !== 'sending' && reply ? <p className="assist-reply">{reply}</p> : null}
            {status !== 'sending' && error ? (
              <p className="assist-error">
                <AlertIcon />
                <span>{error}</span>
              </p>
            ) : null}
            {speech.error ? (
              <p className="assist-error">
                <AlertIcon />
                <span>{speech.error}</span>
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <form className="assist-form" onSubmit={onSubmit}>
        {canSpeak ? (
          <>
            <button
              type="button"
              className={`icon-button assist-mic${speech.listening ? ' is-listening' : ''}`}
              aria-pressed={speech.listening}
              aria-label={speech.listening ? 'Stop listening' : 'Speak'}
              aria-describedby={noteId}
              title={speech.listening ? 'Stop listening' : 'Speak'}
              onClick={() => (speech.listening ? speech.stop() : speech.start())}
            >
              {speech.listening ? <StopIcon /> : <MicIcon />}
            </button>
            <button
              type="button"
              className="icon-button is-text assist-lang"
              lang={lang === 'th-TH' ? 'th' : 'en'}
              aria-label={lang === 'th-TH' ? 'Speech in Thai. Switch to English' : 'Speech in English. Switch to Thai'}
              title={lang === 'th-TH' ? 'Speech in Thai' : 'Speech in English'}
              onClick={() => setLang(lang === 'th-TH' ? 'en-US' : 'th-TH')}
              disabled={speech.listening}
            >
              {lang === 'th-TH' ? 'ไทย' : 'EN'}
            </button>
          </>
        ) : null}
        <label className="sr-only" htmlFor={inputId}>
          {canSpeak ? 'Say or type a change or a question' : 'Type a change or a question'}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className="assist-input"
          type="text"
          enterKeyHint="send"
          autoComplete="off"
          maxLength={MAX_TEXT}
          placeholder={speech.listening ? 'Listening' : phone ? (canSpeak ? 'Say or type' : 'Type a change or a question') : 'A change or a question, such as: make it an office'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-describedby={hasOutput ? outId : undefined}
        />
        <button type="submit" className="icon-button assist-send" aria-label="Send" title="Send" disabled={!text.trim() || status === 'sending'}>
          <SendIcon />
        </button>
        <button type="button" className="icon-button assist-fold" onClick={close} aria-label="Close the bar" title="Close">
          <CrossIcon />
        </button>
      </form>
      {canSpeak ? (
        <p id={noteId} className="assist-note" hidden={!showSpeechNote(usedBefore, speech.listening)}>
          {SPEECH_NOTE}
        </p>
      ) : null}
    </section>
  );
}

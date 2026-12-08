// "From a deed" in the Plot section: choose, drop or paste a picture or PDF of the title deed (on a phone,
// take a picture), then "Reading the deed" with a way to cancel. The review opens as a dialog (DeedReview).

import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { AlertIcon, CrossIcon, InfoIcon } from '../ui/icons';
import { useDeedStore } from './deedStore';
import './deed.css';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** What goes with the file (see client.ts: a picture is redrawn on a canvas as a new JPEG; a PDF goes as it is). */
export const DEED_FILE_NOTE = 'A PDF is sent whole, with hidden details such as its author. A picture is redrawn first, shrunk if large, and loses its hidden details.';

function DeedIcon() {
  return (
    <svg className="icon" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 2.8h7l3.2 3.2V17.2H5Z" />
      <path d="M12 2.8V6h3.2" />
      <path d="m7.5 10.5 2.5-1.5 2.8 1.8-.8 3.2-3.6.5Z" />
    </svg>
  );
}

const fileFrom = (list: FileList | null | undefined): File | null => {
  if (!list) return null;
  for (const f of Array.from(list)) if (f.type.startsWith('image/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return f;
  return null;
};

/** The way in, as the first way to make a plot. `ready` is false until the site data is loaded. */
export function DeedEntry({ ready }: { ready: boolean }) {
  const phase = useDeedStore((s) => s.phase);
  const error = useDeedStore((s) => s.error);
  const d = useDeedStore.getState;
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [info, setInfo] = useState(false);
  const infoId = useId();
  const [phone] = useState(() => window.matchMedia('(pointer: coarse)').matches);

  const start = (file: File | null) => {
    if (file && ready) void d().read(file);
  };

  // Paste a picture while the way in is on screen.
  useEffect(() => {
    if (phase !== 'idle' || !ready) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const f = fileFrom(e.clipboardData?.files);
      if (!f) return;
      e.preventDefault();
      start(f);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  if (phase === 'reading') {
    return (
      <div className="deed-entry" role="status">
        <div className="deed-reading">
          <p aria-live="polite">Reading the deed</p>
          <button type="button" className="button" onClick={() => d().cancelReading()}>
            Cancel
          </button>
        </div>
        <p className="field-hint">This takes up to half a minute.</p>
      </div>
    );
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    start(fileFrom(e.dataTransfer?.files));
  };
  return (
    <div
      className={`deed-entry${over ? ' is-over' : ''}`}
      onDragOver={(e) => {
        if (!ready) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div className="actions">
        <button type="button" className="button is-primary" onClick={() => pick.current?.click()} disabled={!ready}>
          <DeedIcon />
          From a deed
        </button>
        {phone ? (
          <button type="button" className="button" onClick={() => camera.current?.click()} disabled={!ready}>
            Take a picture
          </button>
        ) : null}
        <button
          type="button"
          className="icon-button deed-info"
          aria-expanded={info}
          aria-controls={infoId}
          aria-label="About reading a deed"
          title="About reading a deed"
          onClick={() => setInfo(!info)}
        >
          <InfoIcon />
        </button>
      </div>
      <div id={infoId} hidden={!info}>
        <p className="field-hint">
          {phone ? 'A picture or PDF of the title deed.' : 'Choose, drop or paste a picture or PDF of the title deed.'} It is sent to Anthropic's API to be read; this tool does not keep it.
        </p>
        <p className="field-hint">{DEED_FILE_NOTE}</p>
      </div>
      <input
        ref={pick}
        className="deed-file"
        type="file"
        accept={ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          start(fileFrom(e.target.files));
          e.target.value = '';
        }}
      />
      <input
        ref={camera}
        className="deed-file"
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          start(fileFrom(e.target.files));
          e.target.value = '';
        }}
      />
      {error ? (
        <div className="message is-fail" role="alert">
          <AlertIcon />
          <span>{error}</span>
          <button type="button" className="icon-button" onClick={() => d().dismissError()} aria-label="Dismiss" title="Dismiss">
            <CrossIcon />
          </button>
        </div>
      ) : null}
    </div>
  );
}

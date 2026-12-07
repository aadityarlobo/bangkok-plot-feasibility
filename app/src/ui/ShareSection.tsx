// Copy a link that reopens this case, open the summary to print, and download the selected design as
// files for the architect.

import { useEffect, useId, useRef, useState } from 'react';
import type { SiteMeta } from '../data/parse';
import type { ExportFormat } from '../export';
import { shownDesign, useResultsStore } from '../state/results';
import { architectFile, FILE_FORMATS, filesBlocked, saveFile } from './architectFiles';
import { DocIcon, DownloadIcon, LinkIcon } from './icons';
import { caseLink } from './share';

function ArchitectFiles({ meta }: { meta: SiteMeta | null }) {
  const id = useId();
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const stale = useResultsStore((s) => s.stale);
  const pushed = useResultsStore((s) => s.pushed);
  const [failed, setFailed] = useState(false);
  const blocked = filesBlocked({ result, selected, stale });
  const design = result?.designs.find((d) => d.id === selected && d.available) ?? null;
  const isPushed = !!(result && shownDesign({ result, selected, pushed })?.pushed);

  const download = (format: ExportFormat) => {
    try {
      const file = architectFile(format, caseLink(meta) ?? window.location.href);
      if (file) saveFile(file);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="file-group" role="group" aria-labelledby={`${id}-title`}>
      <div className="file-head">
        <h3 className="sub-title" id={`${id}-title`}>
          Files for the architect
        </h3>
        <p className="field-hint" id={`${id}-what`}>
          {blocked ?? `Design ${design?.id}, ${design?.name}${isPushed ? ', as offered, without the push' : ''}.`}
        </p>
      </div>
      <ul className="file-list">
        {FILE_FORMATS.map((f) => (
          <li key={f.format} className="file-row">
            <button type="button" className="button file-button" onClick={() => download(f.format)} disabled={blocked !== null} aria-describedby={`${id}-${f.format} ${id}-what`}>
              <DownloadIcon />
              {f.label}
            </button>
            <span className="field-hint" id={`${id}-${f.format}`}>
              {f.hint}
            </span>
          </li>
        ))}
      </ul>
      {failed ? (
        <p className="field-error" role="alert">
          This file could not be made. Try again after the figures update.
        </p>
      ) : null}
      <p className="field-hint">Feasibility study, not a permit drawing.</p>
    </div>
  );
}

export function ShareSection({ meta }: { meta: SiteMeta | null }) {
  const hasResult = useResultsStore((s) => s.result !== null);
  const openDialog = useResultsStore((s) => s.openDialog);
  const [state, setState] = useState<{ kind: 'idle' | 'copied' | 'manual'; link: string }>({ kind: 'idle', link: '' });
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.kind !== 'copied') return;
    const t = window.setTimeout(() => setState({ kind: 'idle', link: '' }), 4000);
    return () => window.clearTimeout(t);
  }, [state.kind]);

  const copy = async () => {
    const link = caseLink(meta);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setState({ kind: 'copied', link });
    } catch {
      setState({ kind: 'manual', link });
      requestAnimationFrame(() => box.current?.select());
    }
  };

  return (
    <section className="section" aria-labelledby="share-heading">
      <div className="section-head">
        <h2 id="share-heading" className="section-title">Share</h2>
        <span className="section-aside" aria-live="polite">{state.kind === 'copied' ? 'Link copied' : ''}</span>
      </div>
      <div className="actions is-even">
        <button type="button" className="button" onClick={copy}>
          <LinkIcon />
          Copy link
        </button>
        <button type="button" className="button" onClick={() => openDialog('summary')} disabled={!hasResult}>
          <DocIcon />
          Summary to print
        </button>
      </div>
      {state.kind === 'manual' ? (
        <>
          <p className="field-hint">The browser did not allow copying. Select the link below and copy it.</p>
          <input ref={box} className="link-box" readOnly value={state.link} aria-label="Link to this case" onFocus={(e) => e.currentTarget.select()} />
        </>
      ) : null}
      <ArchitectFiles meta={meta} />
    </section>
  );
}

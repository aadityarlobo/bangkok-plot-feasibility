// Copy a link that reopens this case, and open the summary to print.

import { useEffect, useRef, useState } from 'react';
import type { SiteMeta } from '../data/parse';
import { useResultsStore } from '../state/results';
import { DocIcon, LinkIcon } from './icons';
import { caseLink } from './share';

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
      <div className="actions">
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
    </section>
  );
}

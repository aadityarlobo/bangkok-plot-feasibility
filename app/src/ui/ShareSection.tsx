// Copy a link that reopens this case, and open the one-page summary.

import { useRef, useState } from 'react';
import type { SiteMeta } from '../data/parse';
import { useResultsStore } from '../state/results';
import { DocIcon, LinkIcon } from './icons';
import { caseLink, FEASIBILITY_SENTENCE } from './share';

export function ShareSection({ meta }: { meta: SiteMeta | null }) {
  const hasResult = useResultsStore((s) => s.result !== null);
  const openDialog = useResultsStore((s) => s.openDialog);
  const [state, setState] = useState<{ kind: 'idle' | 'copied' | 'manual'; link: string }>({ kind: 'idle', link: '' });
  const box = useRef<HTMLInputElement>(null);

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
      <p className="field-hint" aria-live="polite">
        {state.kind === 'copied' ? 'Link copied. It reopens this plot with every input as it is now.' : state.kind === 'manual' ? 'The browser did not allow copying. Select the link below and copy it.' : 'The link carries every input, so it reopens this case.'}
      </p>
      {state.kind === 'manual' ? <input ref={box} className="link-box" readOnly value={state.link} aria-label="Link to this case" onFocus={(e) => e.currentTarget.select()} /> : null}
      <p className="field-hint">{FEASIBILITY_SENTENCE}</p>
    </section>
  );
}

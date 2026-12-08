// Where the data and the rules come from. A one-line bar over the map opens the Sources panel, which
// lists each data file with its source layer, fetch date, count and known gaps, each legal document
// with its link, and the licence position: the city publishes none (SPEC 16.9).

import type { SiteMeta } from '../data/parse';
import { formatWhole } from '../data/units';
import { useResultsStore } from '../state/results';
import { DocIcon, ExternalIcon } from './icons';
import { Modal } from './Modal';
import { DATA_CREDIT, dateText, FILE_TEXT, LICENCE_NOTE, legalDocuments, servicePath } from './sourcesText';

export function SourcesBar({ meta, compact = false, credit = false }: { meta: SiteMeta | null; compact?: boolean; credit?: boolean }) {
  const openDialog = useResultsStore((s) => s.openDialog);
  if (credit) {
    // Over the map: one small line in the corner; the button opens the full sources.
    return (
      <footer className="map-corner-credit">
        <button type="button" className="credit-button" onClick={() => openDialog('sources')} aria-label="Sources: BMA City Planning and OpenStreetMap">
          BMA, © OpenStreetMap · Sources
        </button>
      </footer>
    );
  }
  return (
    <footer className={compact ? 'sources-line' : 'sources glass'}>
      <p>
        Site data: BMA City Planning{meta?.fetchedAt ? `, ${dateText(meta.fetchedAt)}` : ''}. Map: © OpenStreetMap contributors.
      </p>
      <button type="button" className="button is-quiet is-small" onClick={() => openDialog('sources')}>
        <DocIcon />
        Sources
      </button>
    </footer>
  );
}

export function SourcesPanel({ meta }: { meta: SiteMeta | null }) {
  const dialog = useResultsStore((s) => s.dialog);
  const openDialog = useResultsStore((s) => s.openDialog);
  const byFile = new Map<string, NonNullable<SiteMeta>['sources']>();
  for (const s of meta?.sources ?? []) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  return (
    <Modal open={dialog === 'sources'} title="Sources" onClose={() => openDialog(null)} className="sources-modal">
      <section className="doc-section">
        <h3>Site data</h3>
        <p>
          {meta?.credit ?? DATA_CREDIT}.{meta?.fetchedAt ? ` Fetched ${dateText(meta.fetchedAt)} from the city's map server and shipped with the app; nothing is fetched from the city at run time.` : ''}
        </p>
        <ul className="source-list">
          {[...byFile.entries()].map(([file, layers]) => {
            const text = FILE_TEXT[file];
            const total = layers.reduce((n, l) => n + (l.count ?? 0), 0);
            return (
              <li key={file}>
                <p className="source-name">
                  {file} <span className="num">{formatWhole(total)} {total === 1 ? 'feature' : 'features'}</span>
                </p>
                {text ? <p>{text.what}.</p> : null}
                <p className="field-hint">
                  Source {layers.length === 1 ? 'layer' : 'layers'}: {layers.map((l) => `${servicePath(l.service)}, layer ${l.layer ?? 'unknown'}${layers.length > 1 && l.count !== null ? ` (${formatWhole(l.count)})` : ''}`).join('; ')}.
                </p>
                {text && meta ? <p className="field-hint">Gaps: {text.gaps(meta)}</p> : null}
              </li>
            );
          })}
        </ul>
        {meta?.warnings.length ? <p className="field-hint">Warnings from the fetch: {meta.warnings.join(' ')}</p> : null}
        <p className="field-hint">{LICENCE_NOTE}</p>
      </section>
      <section className="doc-section">
        <h3>Legal documents</h3>
        <ul className="source-list">
          {legalDocuments().map((d) => (
            <li key={`${d.document}${d.url}`}>
              <p className="source-name">{d.document}</p>
              <p className="field-hint">Cited: {d.clauses.join('; ')}.</p>
              {d.unverified ? <p className="field-hint">{d.unverified === 1 ? '1 rule from it is' : `${d.unverified} rules from it are`} marked as not checked against the legal text.</p> : null}
              <a href={d.url} target="_blank" rel="noreferrer" className="source-link">
                {d.url}
                <ExternalIcon />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section className="doc-section">
        <h3>Base map</h3>
        <p>
          <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>,{' '}
          <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">OpenMapTiles</a>,{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>. A background picture only; never used in a calculation.
        </p>
      </section>
    </Modal>
  );
}

// The rules that apply: one row per engine rule row, grouped by family in the family's colour.
// Opening a row shows the statement, the source and its verification. Selecting a family (its chip
// or one of its rows) highlights on the map what that rule removed.

import { useState } from 'react';
import type { RuleRow } from '../engine';
import type { RuleFamily } from '../rules';
import { useResultsStore } from '../state/results';
import { AlertIcon, ChevronIcon, ExternalIcon } from './icons';
import { FAMILY_LABEL, FAMILY_MAP_TEXT, groupRules, isMapFamily, isVerified, MAP_FAMILIES, ruleStatement, TRACK_LABEL, VERIFICATION_TEXT } from './view/model';

/** The four map colours as toggles: the same hue on the map and in the list. */
export function RuleLegend() {
  const family = useResultsStore((s) => s.family);
  const hasResult = useResultsStore((s) => s.result?.attribution != null);
  const toggle = useResultsStore((s) => s.toggleFamily);
  return (
    <div className="legend" role="group" aria-label="Highlight what a rule removed">
      {MAP_FAMILIES.map((f) => (
        <button key={f} type="button" className="legend-item" data-rule={f} aria-pressed={family === f} disabled={!hasResult} onClick={() => toggle(f)}>
          <span className="legend-swatch" aria-hidden="true" />
          {FAMILY_LABEL[f]}
        </button>
      ))}
    </div>
  );
}

function RuleItem({ row, uid, open, onToggle }: { row: RuleRow; uid: string; open: boolean; onToggle(): void }) {
  const statement = ruleStatement(row.ruleId);
  const bodyId = `rule-body-${uid}`;
  return (
    <li className={`rule-row${row.binding ? ' is-binding' : ''}${row.informative ? ' is-informative' : ''}`}>
      <button type="button" className="rule-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="rule-main">
          <span className="rule-label">
            {row.label}
            {row.track ? <span className="tag">{TRACK_LABEL[row.track]}</span> : null}
          </span>
          <span className="rule-required">{row.required.text}</span>
          <span className="rule-marks">
            {row.binding ? (
              <span className="pill is-binding" title="This rule limits the building on this plot.">
                Limits this plot
              </span>
            ) : null}
            {row.informative ? <span className="pill is-quiet" title="Shown for information; it does not limit the building.">For information</span> : null}
            {!isVerified(row.verification) ? (
              <span className="pill is-warn" title={VERIFICATION_TEXT[row.verification]}>
                <AlertIcon />
                {row.verification === 'not verified' ? 'Not verified' : 'Secondary copy'}
              </span>
            ) : null}
          </span>
        </span>
        <ChevronIcon />
      </button>
      {open ? (
        <div className="rule-body" id={bodyId}>
          {statement ? <p>{statement}</p> : null}
          <p>
            <span className="check-key">Here</span> {row.valueUsed.text}
          </p>
          <p className="rule-source">
            {row.document}, {row.clause}.
          </p>
          {row.thai ? (
            <blockquote className="rule-quote">
              <p lang="th">{row.thai}</p>
              <p className="rule-translation">{row.english}</p>
            </blockquote>
          ) : (
            <p className="rule-translation">{row.english}</p>
          )}
          <p className="rule-verification">
            {!isVerified(row.verification) ? <AlertIcon /> : null}
            <span>
              Verification: {row.verification}. {VERIFICATION_TEXT[row.verification]}
            </span>
          </p>
          <a className="button is-quiet is-small" href={row.url} target="_blank" rel="noreferrer">
            Open the source
            <ExternalIcon />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
      ) : null}
    </li>
  );
}

export function RulesSection() {
  const result = useResultsStore((s) => s.result);
  const family = useResultsStore((s) => s.family);
  const setFamily = useResultsStore((s) => s.setFamily);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  if (!result) return null;
  const groups = groupRules(result.rules);
  const indexOf = new Map(result.rules.map((r, i) => [r, i]));
  const toggleRow = (i: number, f: RuleFamily) => {
    const next = new Set(open);
    if (next.has(i)) next.delete(i);
    else {
      next.add(i);
      if (isMapFamily(f)) setFamily(f);
    }
    setOpen(next);
  };
  return (
    <section className="section" aria-labelledby="rules-heading">
      <div className="section-head">
        <h2 id="rules-heading" className="section-title">Rules that apply</h2>
        <span className="section-aside">{result.rules.length} rules</span>
      </div>
      <RuleLegend />
      <p className="field-hint" aria-live="polite">
        {family && isMapFamily(family) ? `${FAMILY_MAP_TEXT[family]} Select it again to clear.` : 'Pick a colour or open a rule to see on the map what it removed.'}
      </p>
      {groups.map((g) => (
        <div key={g.family} className="rule-group" data-rule={g.family}>
          <h3 className="rule-group-title">
            <span className="legend-swatch" aria-hidden="true" />
            {g.label}
          </h3>
          <ul className="rule-list">
            {g.rows.map((row) => {
              const i = indexOf.get(row) ?? 0;
              return <RuleItem key={i} uid={String(i)} row={row} open={open.has(i)} onToggle={() => toggleRow(i, g.family)} />;
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

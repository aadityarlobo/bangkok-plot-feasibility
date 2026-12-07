// The rules that apply to the selected design's track, grouped by family in the family's colour; the
// other track's rules fold into one line. Opening a row shows the statement, the source and its
// verification, and selects that family on the map.

import { useState } from 'react';
import type { Design, RuleRow } from '../engine';
import type { RuleFamily } from '../rules';
import { shownDesign, useResultsStore } from '../state/results';
import { ChevronIcon, ExternalIcon, InfoIcon } from './icons';
import { groupRules, isMapFamily, limitsDesign, isVerified, plainText, ruleStatement, rulesForTrack, TRACK_LABEL, VERIFICATION_TEXT, verificationTag } from './view/model';

function RuleItem({ row, uid, open, limits, onToggle }: { row: RuleRow; uid: string; open: boolean; limits: boolean; onToggle(): void }) {
  const statement = ruleStatement(row.ruleId);
  const bodyId = `rule-body-${uid}`;
  const tag = verificationTag(row.verification);
  return (
    <li className={`rule-row${limits ? ' is-binding' : ''}${row.informative ? ' is-informative' : ''}`}>
      <button type="button" className="rule-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="rule-main">
          <span className="rule-label">{plainText(row.label)}</span>
          <span className="rule-required">{plainText(row.required.text)}</span>
          {limits || tag || row.informative ? (
            <span className="rule-marks">
              {limits ? <span className="rule-binding">Limits this plot</span> : null}
              {row.informative ? <span className="rule-mark">For information</span> : null}
              {tag ? (
                <span className="rule-mark">
                  <InfoIcon />
                  {tag}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
        <ChevronIcon />
      </button>
      {open ? (
        <div className="rule-body" id={bodyId}>
          {statement ? <p>{statement}</p> : null}
          <p>
            <span className="check-key">This plot</span> {plainText(row.valueUsed.text)}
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
            {!isVerified(row.verification) ? <InfoIcon /> : null}
            <span>{VERIFICATION_TEXT[row.verification]}</span>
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

// A rule is marked as the limit only when it is the engine's limit for the design on screen, so the
// rules list can never name a different limit from the headline.
function RuleGroups({ rows, index, open, design, onToggle }: { rows: RuleRow[]; index: Map<RuleRow, number>; open: Set<number>; design: Design | null; onToggle(i: number, f: RuleFamily): void }) {
  const family = useResultsStore((s) => s.family);
  const [shown, setShown] = useState<Set<RuleFamily>>(() => new Set());
  return (
    <>
      {groupRules(rows).map((g) => (
        <details
          key={g.family}
          className="rule-group"
          data-rule={g.family}
          open={shown.has(g.family) || family === g.family}
          onToggle={(e) => {
            const isOpen = e.currentTarget.open;
            if (isOpen === (shown.has(g.family) || family === g.family)) return;
            const next = new Set(shown);
            if (isOpen) next.add(g.family);
            else next.delete(g.family);
            setShown(next);
          }}
        >
          <summary className="rule-group-title">
            <span className="legend-swatch" aria-hidden="true" />
            <span className="rule-group-name">{g.label}</span>
            {g.rows.some((r) => limitsDesign(r, design)) ? <span className="rule-binding">Limits this plot</span> : null}
            <span className="rule-group-count">{g.rows.length}</span>
            <ChevronIcon />
          </summary>
          <ul className="rule-list">
            {g.rows.map((row) => {
              const i = index.get(row) ?? 0;
              return <RuleItem key={i} uid={String(i)} row={row} open={open.has(i)} limits={limitsDesign(row, design)} onToggle={() => onToggle(i, g.family)} />;
            })}
          </ul>
        </details>
      ))}
    </>
  );
}

export function RulesSection() {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const trackOnScreen = useResultsStore((s) => s.track);
  const setFamily = useResultsStore((s) => s.setFamily);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  if (!result) return null;
  const design = shownDesign({ result, selected, pushed });
  const track = design?.track ?? trackOnScreen;
  const { mine, other } = rulesForTrack(result.rules, track);
  const index = new Map(result.rules.map((r, i) => [r, i]));
  const toggleRow = (i: number, f: RuleFamily) => {
    const next = new Set(open);
    if (next.has(i)) next.delete(i);
    else {
      next.add(i);
      if (isMapFamily(f)) setFamily(f);
    }
    setOpen(next);
  };
  const otherTrack = track === 'tower' ? 'lowrise' : 'tower';
  return (
    <section className="section" aria-labelledby="rules-heading">
      <div className="section-head">
        <h2 id="rules-heading" className="section-title">Rules for the {TRACK_LABEL[track].toLowerCase()}</h2>
        <span className="section-aside">{mine.length} rules</span>
      </div>
      <RuleGroups rows={mine} index={index} open={open} design={design} onToggle={toggleRow} />
      {other.length ? (
        <details className="disclosure sub">
          <summary className="disclosure-summary">
            <h3 className="sub-title">
              Rules for the {TRACK_LABEL[otherTrack].toLowerCase()} only ({other.length})
            </h3>
          </summary>
          <div className="disclosure-body">
            <RuleGroups rows={other} index={index} open={open} design={null} onToggle={toggleRow} />
          </div>
        </details>
      ) : null}
    </section>
  );
}

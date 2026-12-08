// A row of mutually exclusive options, built on native radio buttons so arrow keys work.

import { useId, type ReactNode } from 'react';

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

interface Props<T extends string | number> {
  legend: ReactNode;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange(value: T): void;
  hint?: ReactNode;
  /** Hide the legend visually (it stays for screen readers). */
  quietLegend?: boolean;
  /** The longest hint this control can show: its space is kept, so a hint coming or going moves nothing below. */
  reserve?: ReactNode;
}

export function Segmented<T extends string | number>({ legend, value, options, onChange, hint, quietLegend, reserve }: Props<T>) {
  const name = useId();
  return (
    <fieldset className="field">
      <legend className={quietLegend ? 'sr-only' : 'field-label'}>{legend}</legend>
      <div className="segmented" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label key={o.value} className="segment">
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {reserve !== undefined ? (
        <div className="hint-slot">
          <p className="field-hint hint-reserve" aria-hidden="true">
            {reserve}
          </p>
          {hint ? <p className="field-hint">{hint}</p> : null}
        </div>
      ) : hint ? (
        <p className="field-hint">{hint}</p>
      ) : null}
    </fieldset>
  );
}

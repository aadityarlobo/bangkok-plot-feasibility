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
}

export function Segmented<T extends string | number>({ legend, value, options, onChange, hint, quietLegend }: Props<T>) {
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
      {hint ? <p className="field-hint">{hint}</p> : null}
    </fieldset>
  );
}

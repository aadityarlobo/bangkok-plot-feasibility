// A number with a unit, minus and plus steppers, and its range checked as you type.
// Valid values apply at once; an invalid entry shows why and is not applied.

import { useId, useState, type ReactNode } from 'react';
import { AlertIcon, MinusIcon, PlusIcon } from '../icons';

interface Props {
  label: ReactNode;
  value: number | null;
  min: number;
  max: number;
  step: number;
  decimals: number;
  unit: string;
  onChange(value: number | null): void;
  /** Empty is allowed and means "none" (onChange(null)). */
  clearable?: boolean;
  /** Empty is shown as an error asking for a value. */
  required?: boolean;
  hint?: ReactNode;
}

const show = (v: number | null, decimals: number) => (v === null ? '' : v.toFixed(decimals));

export function NumberField({ label, value, min, max, step, decimals, unit, onChange, clearable, required, hint }: Props) {
  const id = useId();
  const [text, setText] = useState(show(value, decimals));
  const [focused, setFocused] = useState(false);

  const [synced, setSynced] = useState(value);
  // Follow outside changes (undo, a link) unless the user is typing.
  if (!focused && value !== synced) {
    setSynced(value);
    setText(show(value, decimals));
  }

  const trimmed = text.trim();
  const parsed = trimmed === '' ? null : Number(trimmed);
  let error: string | null = null;
  if (parsed === null) {
    if (required) error = `Required. Enter ${min} to ${max} ${unit}.`;
  } else if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    error = `Enter a number from ${min} to ${max} ${unit}.`;
  }

  const apply = (next: string) => {
    setText(next);
    const t = next.trim();
    if (t === '') {
      if (clearable) onChange(null);
      return;
    }
    const n = Number(t);
    if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
  };

  const stepBy = (dir: 1 | -1) => {
    const base = parsed !== null && Number.isFinite(parsed) ? parsed : (value ?? min);
    const next = Math.min(max, Math.max(min, Math.round((base + dir * step) / step) * step));
    setText(next.toFixed(decimals));
    onChange(Number(next.toFixed(decimals)));
  };

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className={`stepper${error ? ' is-invalid' : ''}`}>
        <button type="button" className="stepper-button" onClick={() => stepBy(-1)} aria-label="Decrease" disabled={value !== null && value <= min}>
          <MinusIcon />
        </button>
        <div className="stepper-input">
          <input
            id={id}
            inputMode="decimal"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={[hint ? hintId : '', error ? errorId : ''].join(' ').trim() || undefined}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              if (!error) setText(show(value, decimals));
            }}
            onChange={(e) => apply(e.target.value)}
          />
          <span className="stepper-unit" aria-hidden="true">{unit}</span>
        </div>
        <button type="button" className="stepper-button" onClick={() => stepBy(1)} aria-label="Increase" disabled={value !== null && value >= max}>
          <PlusIcon />
        </button>
      </div>
      {error ? (
        <p className="field-error" id={errorId}>
          <AlertIcon />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? <p className="field-hint" id={hintId}>{hint}</p> : null}
    </div>
  );
}

// A number with a unit, minus and plus steppers, and its range checked as you type.
// Valid values apply at once; an invalid entry shows why and is not applied. The field always shows
// the value in use (see numberText.ts), so what you read is what the engine gets.

import { useId, useState, type ReactNode } from 'react';
import { AlertIcon, MinusIcon, PlusIcon } from '../icons';
import { formatFieldValue, parseFieldText, stepValue } from './numberText';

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

export function NumberField({ label, value, min, max, step, decimals, unit, onChange, clearable, required, hint }: Props) {
  const id = useId();
  const [text, setText] = useState(formatFieldValue(value, decimals));
  const [focused, setFocused] = useState(false);

  const [synced, setSynced] = useState(value);
  // Follow outside changes (undo, a link) unless the user is typing.
  if (!focused && value !== synced) {
    setSynced(value);
    setText(formatFieldValue(value, decimals));
  }

  const parsed = parseFieldText(text);
  let error: string | null = null;
  if (parsed.kind === 'empty') {
    if (required) error = `Required. Enter ${min} to ${max} ${unit}.`;
  } else if (parsed.kind === 'bad') {
    error = parsed.reason;
  } else if (parsed.value < min || parsed.value > max) {
    error = `Enter a number from ${min} to ${max} ${unit}.`;
  }

  const apply = (next: string) => {
    setText(next);
    const p = parseFieldText(next);
    if (p.kind === 'empty') {
      if (clearable) onChange(null);
      return;
    }
    if (p.kind === 'ok' && p.value >= min && p.value <= max) {
      setSynced(p.value);
      onChange(p.value);
    }
  };

  const stepBy = (dir: 1 | -1) => {
    const base = parsed.kind === 'ok' ? parsed.value : (value ?? min);
    const next = stepValue(base, dir, step, min, max);
    setText(formatFieldValue(next, decimals));
    setSynced(next);
    onChange(next);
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
              if (!error) setText(formatFieldValue(value, decimals));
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

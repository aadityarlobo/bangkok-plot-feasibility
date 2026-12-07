// An on/off setting.

import { useId, type ReactNode } from 'react';

interface Props {
  label: ReactNode;
  checked: boolean;
  onChange(checked: boolean): void;
  hint?: ReactNode;
}

export function Switch({ label, checked, onChange, hint }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label className="switch" htmlFor={id}>
        <span className="switch-label">{label}</span>
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? `${id}-hint` : undefined} />
        <span className="switch-track" aria-hidden="true" />
      </label>
      {hint ? <p className="field-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

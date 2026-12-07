// A glass dialog over the map, on the native <dialog>: it traps focus, Escape closes it, and focus
// returns to the button that opened it.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { CrossIcon } from './icons';

interface Props {
  open: boolean;
  title: string;
  onClose(): void;
  className?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function Modal({ open, title, onClose, className, actions, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`modal glass${className ? ` ${className}` : ''}`}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside the card) closes it.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open ? (
        <div className="modal-card">
          <header className="modal-head">
            <h2 id={`${id}-title`} className="modal-title">{title}</h2>
            <div className="modal-actions">
              {actions}
              <button type="button" className="icon-button" onClick={onClose} aria-label="Close" title="Close (Escape)">
                <CrossIcon />
              </button>
            </div>
          </header>
          <div className="modal-body">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}

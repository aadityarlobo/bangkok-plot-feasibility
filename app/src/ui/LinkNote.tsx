// A note when an opened link could not be used exactly as it was.

import { useCaseStore } from '../state/store';
import { AlertIcon, CrossIcon } from './icons';

export function LinkNote() {
  const note = useCaseStore((s) => s.linkNote);
  const dismiss = useCaseStore((s) => s.dismissLinkNote);
  if (!note) return null;
  return (
    <div className="notice" role="status">
      <AlertIcon />
      <p>{note}</p>
      <button type="button" className="icon-button" onClick={dismiss} aria-label="Dismiss the note">
        <CrossIcon />
      </button>
    </div>
  );
}

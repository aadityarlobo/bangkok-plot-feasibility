// Keyboard: Enter closes the outline, Escape cancels drawing or clears the selection,
// Delete removes the selected corner, Ctrl or Cmd with Z undoes, with Shift (or Y) redoes.

import { useEffect } from 'react';
import { useCaseStore } from '../state/store';

function typingIn(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typingIn(e.target)) return;
      const s = useCaseStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
      } else if (e.key === 'Enter' && s.drawing && s.draft.length >= 3) {
        e.preventDefault();
        s.finishDrawing();
      } else if (e.key === 'Escape') {
        if (s.drawing) s.cancelDrawing();
        else {
          s.selectCorner(null);
          s.selectEdge(null);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedCorner) {
        e.preventDefault();
        s.removeCorner(s.selectedCorner);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

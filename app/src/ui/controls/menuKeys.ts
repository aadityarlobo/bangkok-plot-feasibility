// What a key does to a menu (a button that opens a list of choices). Pure, so it is tested without a page.
// Closed: Enter, Space and the arrow keys open it on the current choice; a letter opens it on the next
// choice starting with that letter. Open: the arrows, Home and End move, Enter or Space picks, Escape or
// Tab closes without picking, a letter jumps to the next choice starting with it.

export type MenuAction =
  | { type: 'none' }
  | { type: 'open'; active: number }
  | { type: 'move'; active: number }
  | { type: 'pick'; index: number }
  | { type: 'close' };

const NONE: MenuAction = { type: 'none' };

/** Index of the next label after `from` (wrapping) that starts with `letter`, or -1. */
export function nextByLetter(labels: readonly string[], from: number, letter: string): number {
  const l = letter.toLowerCase();
  const n = labels.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k + n) % n;
    if (labels[i].trim().toLowerCase().startsWith(l)) return i;
  }
  return -1;
}

const isLetter = (key: string): boolean => key.length === 1 && /\S/.test(key);

/**
 * @param open whether the list is showing
 * @param active the highlighted choice while open
 * @param current the choice in use
 */
export function menuKey(key: string, open: boolean, active: number, current: number, labels: readonly string[], mod = false): MenuAction {
  const n = labels.length;
  if (!n || mod) return NONE;
  const start = current >= 0 ? current : 0;
  if (!open) {
    if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowUp') return { type: 'open', active: start };
    if (key === 'Home') return { type: 'open', active: 0 };
    if (key === 'End') return { type: 'open', active: n - 1 };
    if (isLetter(key)) {
      const i = nextByLetter(labels, start, key);
      return i >= 0 ? { type: 'open', active: i } : NONE;
    }
    return NONE;
  }
  switch (key) {
    case 'ArrowDown':
      return { type: 'move', active: Math.min(n - 1, active + 1) };
    case 'ArrowUp':
      return { type: 'move', active: Math.max(0, active - 1) };
    case 'Home':
    case 'PageUp':
      return { type: 'move', active: 0 };
    case 'End':
    case 'PageDown':
      return { type: 'move', active: n - 1 };
    case 'Enter':
    case ' ':
      return { type: 'pick', index: active };
    case 'Escape':
    case 'Tab':
      return { type: 'close' };
    default: {
      if (!isLetter(key)) return NONE;
      const i = nextByLetter(labels, active, key);
      return i >= 0 ? { type: 'move', active: i } : NONE;
    }
  }
}

/** Where the list goes: below the trigger unless it does not fit there and there is more room above. */
export function menuPlacement(trigger: { top: number; bottom: number }, listHeight: number, viewTop: number, viewBottom: number, gap = 4, margin = 8): { above: boolean; maxHeight: number } {
  const below = viewBottom - trigger.bottom - gap - margin;
  const above = trigger.top - viewTop - gap - margin;
  const up = listHeight > below && above > below;
  return { above: up, maxHeight: Math.max(0, Math.floor(up ? above : below)) };
}

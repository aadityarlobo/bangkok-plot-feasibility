// Which arrangement of panels fits the window: both side panels, one panel, or a phone sheet.

import { useSyncExternalStore } from 'react';

export type Layout = 'wide' | 'medium' | 'phone';

const PHONE = '(max-width: 760px)';
const MEDIUM = '(max-width: 1180px)';

function read(): Layout {
  if (window.matchMedia(PHONE).matches) return 'phone';
  return window.matchMedia(MEDIUM).matches ? 'medium' : 'wide';
}

function subscribe(onChange: () => void): () => void {
  const lists = [PHONE, MEDIUM].map((q) => window.matchMedia(q));
  for (const l of lists) l.addEventListener('change', onChange);
  return () => {
    for (const l of lists) l.removeEventListener('change', onChange);
  };
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, read);
}

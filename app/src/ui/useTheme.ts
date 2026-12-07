// Applies the theme to the page: the user's choice, or the system setting.

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useCaseStore } from '../state/store';
import type { Theme } from '../state/theme';

const DARK = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia(DARK);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

const systemDark = () => window.matchMedia(DARK).matches;

/** The theme in effect, kept on the root element as data-theme. */
export function useTheme(): Theme {
  const preference = useCaseStore((s) => s.theme);
  const dark = useSyncExternalStore(subscribe, systemDark);
  const theme: Theme = preference === 'system' ? (dark ? 'dark' : 'light') : preference;
  // A layout effect runs before the map's effects, which read colours from the CSS variables.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#f3f2ee');
  }, [theme]);
  return theme;
}

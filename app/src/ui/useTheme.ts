// Applies the theme to the page: the user's choice, or the system setting. A change of theme eases the
// panel colours over 240 ms (base.css, .theme-easing); with reduced motion it is immediate.

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useCaseStore } from '../state/store';
import type { Theme } from '../state/theme';

const DARK = '(prefers-color-scheme: dark)';
const REDUCED = '(prefers-reduced-motion: reduce)';
/** A little longer than --theme-ease, so the last frame lands before the easing class goes. */
const EASE_WINDOW_MS = 320;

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
  const timer = useRef<number | undefined>(undefined);
  // A layout effect runs before the map's effects, which read colours from the CSS variables.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const changing = root.dataset.theme !== undefined && root.dataset.theme !== theme;
    if (changing && !window.matchMedia(REDUCED).matches) {
      // The class and the new colours land in the same style pass, so the colours ease instead of jumping.
      root.classList.add('theme-easing');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => root.classList.remove('theme-easing'), EASE_WINDOW_MS);
    }
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#f3f2ee');
  }, [theme]);
  useLayoutEffect(() => () => window.clearTimeout(timer.current), []);
  return theme;
}

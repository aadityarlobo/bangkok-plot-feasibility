// Applies the theme to the page: the user's choice, or the system setting. A change of theme marks the root
// with data-theme-fading for THEME_FADE ms, while every surface, text and border eases (base.css); the map
// fades over the same time (MapController). With reduced motion it is immediate.

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useCaseStore } from '../state/store';
import type { Theme } from '../state/theme';
import { THEME_FADE } from '../scene/MapController';

const DARK = '(prefers-color-scheme: dark)';
const REDUCED = '(prefers-reduced-motion: reduce)';
/** How long the root carries data-theme-fading, ms: the length of the fade. */
const EASE_WINDOW_MS = THEME_FADE;

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia(DARK);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

const systemDark = () => window.matchMedia(DARK).matches;

/** Cancels a pending removal of the mark: a timer (positive) or the frame that starts it (negative). */
function clearMark(id: number | undefined): void {
  if (id === undefined) return;
  if (id < 0) cancelAnimationFrame(-id);
  else window.clearTimeout(id);
}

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
      // The mark and the new colours land in the same style pass, so the colours ease instead of jumping.
      root.setAttribute('data-theme-fading', '');
      window.clearTimeout(timer.current);
      // The transitions start with the next frame: the mark stays the full fade from then.
      const frame = requestAnimationFrame(() => {
        timer.current = window.setTimeout(() => root.removeAttribute('data-theme-fading'), EASE_WINDOW_MS);
      });
      timer.current = -frame;
    }
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#f3f2ee');
  }, [theme]);
  useLayoutEffect(() => () => clearMark(timer.current), []);
  return theme;
}

// Light or dark: follows the system unless the user picks one. The choice is kept on this device only.

export type ThemePreference = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'plot-theme';

export function readThemePreference(): ThemePreference {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePreference(t: ThemePreference): void {
  try {
    if (t === 'system') globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, t);
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
}

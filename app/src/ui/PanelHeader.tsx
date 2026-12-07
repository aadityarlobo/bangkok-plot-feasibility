// The app's name, its place, and the theme toggle.

import { useCaseStore } from '../state/store';
import type { Theme } from '../state/theme';
import { MoonIcon, SunIcon } from './icons';

export function PanelHeader({ theme }: { theme: Theme }) {
  const setTheme = useCaseStore((s) => s.setTheme);
  return (
    <header className="panel-header">
      <div>
        <h1 className="app-title">Plot feasibility</h1>
        <p className="app-place">
          Zone <span lang="th">ย.10-4</span>, Sukhumvit, Bangkok
        </p>
      </div>
      <button
        type="button"
        className="icon-button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      >
        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
      </button>
    </header>
  );
}

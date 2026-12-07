import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Menu } from './Menu';
import { menuKey, menuPlacement, nextByLetter } from './menuKeys';

const LABELS = ['Public road, auto', 'Public road', 'Neighbour', 'Waterway'];

describe('menu keys', () => {
  it('Enter, Space and the arrows open a closed menu on the current choice', () => {
    for (const key of ['Enter', ' ', 'ArrowDown', 'ArrowUp']) expect(menuKey(key, false, 0, 2, LABELS)).toEqual({ type: 'open', active: 2 });
    expect(menuKey('Home', false, 0, 2, LABELS)).toEqual({ type: 'open', active: 0 });
    expect(menuKey('End', false, 0, 2, LABELS)).toEqual({ type: 'open', active: 3 });
  });

  it('a letter opens a closed menu on the next choice starting with it', () => {
    expect(menuKey('w', false, 0, 0, LABELS)).toEqual({ type: 'open', active: 3 });
    expect(menuKey('P', false, 0, 0, LABELS)).toEqual({ type: 'open', active: 1 });
    expect(menuKey('x', false, 0, 0, LABELS)).toEqual({ type: 'none' });
  });

  it('the arrows move without wrapping; Home and End jump', () => {
    expect(menuKey('ArrowDown', true, 1, 0, LABELS)).toEqual({ type: 'move', active: 2 });
    expect(menuKey('ArrowDown', true, 3, 0, LABELS)).toEqual({ type: 'move', active: 3 });
    expect(menuKey('ArrowUp', true, 0, 0, LABELS)).toEqual({ type: 'move', active: 0 });
    expect(menuKey('Home', true, 2, 0, LABELS)).toEqual({ type: 'move', active: 0 });
    expect(menuKey('End', true, 0, 0, LABELS)).toEqual({ type: 'move', active: 3 });
  });

  it('Enter and Space pick; Escape and Tab close without picking', () => {
    expect(menuKey('Enter', true, 2, 0, LABELS)).toEqual({ type: 'pick', index: 2 });
    expect(menuKey(' ', true, 1, 0, LABELS)).toEqual({ type: 'pick', index: 1 });
    expect(menuKey('Escape', true, 2, 0, LABELS)).toEqual({ type: 'close' });
    expect(menuKey('Tab', true, 2, 0, LABELS)).toEqual({ type: 'close' });
  });

  it('a letter in an open menu cycles through the choices that start with it', () => {
    expect(menuKey('p', true, 0, 0, LABELS)).toEqual({ type: 'move', active: 1 });
    expect(menuKey('p', true, 1, 0, LABELS)).toEqual({ type: 'move', active: 0 });
    expect(nextByLetter(LABELS, 3, 'n')).toBe(2);
  });

  it('keys with Ctrl, Alt or Meta are left to the page (undo, shortcuts)', () => {
    expect(menuKey('z', true, 0, 0, LABELS, true)).toEqual({ type: 'none' });
    expect(menuKey('Enter', false, 0, 0, LABELS, true)).toEqual({ type: 'none' });
  });

  it('the list opens below, and above only when it does not fit below and there is more room above', () => {
    expect(menuPlacement({ top: 100, bottom: 144 }, 200, 0, 800)).toEqual({ above: false, maxHeight: 644 });
    expect(menuPlacement({ top: 700, bottom: 744 }, 200, 0, 800)).toEqual({ above: true, maxHeight: 688 });
    // Above a phone keyboard: the visible bottom is 400, not the window's.
    expect(menuPlacement({ top: 300, bottom: 344 }, 200, 0, 400).above).toBe(true);
    // No room either way: the larger side, and the list scrolls.
    expect(menuPlacement({ top: 150, bottom: 194 }, 400, 0, 380)).toEqual({ above: false, maxHeight: 174 });
  });
});

describe('menu markup', () => {
  const options = [
    { value: 'auto', label: 'Public road, auto', hint: 'Automatic: uses the road found beside this edge.' },
    { value: 'neighbour', label: 'Neighbour' },
  ] as const;

  it('is a button with the select-only combobox roles, showing the current choice', () => {
    const html = renderToStaticMarkup(<Menu label="Edge 1 faces" value="neighbour" options={options} onChange={() => {}} />);
    expect(html).toContain('<button type="button" class="menu-trigger" role="combobox" aria-label="Edge 1 faces" aria-haspopup="listbox" aria-expanded="false"');
    expect(html).toContain('<span class="menu-value">Neighbour</span>');
    // Closed, the list is not in the page.
    expect(html).not.toContain('role="listbox"');
  });

  it('shows given words on the button and does not call a lazy option list until needed', () => {
    let called = 0;
    const html = renderToStaticMarkup(
      <Menu
        label="Edge 2 faces"
        value="auto"
        valueText="Public road, nearest"
        options={() => {
          called++;
          return options;
        }}
        onChange={() => {}}
      />,
    );
    expect(html).toContain('<span class="menu-value">Public road, nearest</span>');
    expect(called).toBe(0);
  });
});

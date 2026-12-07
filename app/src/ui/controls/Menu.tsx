// A menu in the app's own look, in place of the browser's select: a button that shows the current choice,
// and a list that opens under it (above it when there is no room below), never wider than the button.
// Focus stays on the button; the list follows it with aria-activedescendant (the select-only combobox
// pattern). The list closes on a click outside, on Escape, on Tab, and when a panel scrolls or the window
// changes size. Keys are in menuKeys.ts.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevronIcon } from '../icons';
import { menuKey, menuPlacement } from './menuKeys';

export interface MenuOption<T extends string> {
  value: T;
  label: string;
  /** One plain line under the label. */
  hint?: string;
}

interface Props<T extends string> {
  /** What the choice is about, for screen readers ("Edge 1 faces"). */
  label: string;
  value: T;
  /** The words on the button; the selected option's label when not given. */
  valueText?: ReactNode;
  /** The choices; a function is only called when they are needed (the list opens or a letter is typed). */
  options: readonly MenuOption<T>[] | (() => readonly MenuOption<T>[]);
  onChange(value: T): void;
  className?: string;
  disabled?: boolean;
}

interface Box {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** The visible part of the window: above an on-screen keyboard, inside any pinch zoom. */
function viewBounds(): { top: number; bottom: number } {
  const vv = window.visualViewport;
  if (!vv) return { top: 0, bottom: window.innerHeight };
  return { top: vv.offsetTop, bottom: Math.min(window.innerHeight, vv.offsetTop + vv.height) };
}

export function Menu<T extends string>({ label, value, valueText, options, onChange, className, disabled }: Props<T>) {
  const id = useId();
  const listId = `${id}-list`;
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** The highlight was last moved by a key: it then shows a focus ring as well. */
  const [keys, setKeys] = useState(false);
  const [box, setBox] = useState<Box | null>(null);
  const [items, setItems] = useState<readonly MenuOption<T>[]>(() => (typeof options === 'function' ? [] : options));

  const read = useCallback(() => (typeof options === 'function' ? options() : options), [options]);
  const shownItems = open ? items : typeof options === 'function' ? items : options;
  const current = shownItems.findIndex((o) => o.value === value);

  const close = useCallback(() => {
    setOpen(false);
    setBox(null);
  }, []);

  const openAt = (fresh: readonly MenuOption<T>[], at: number) => {
    setItems(fresh);
    setActive(Math.max(0, Math.min(fresh.length - 1, at)));
    setOpen(true);
  };

  const pick = (o: MenuOption<T> | undefined) => {
    close();
    trigger.current?.focus();
    if (o && o.value !== value) onChange(o.value);
  };

  // Place the list once it is drawn (its height decides above or below), and again if its choices change.
  useLayoutEffect(() => {
    if (!open || !trigger.current || !list.current) return;
    const r = trigger.current.getBoundingClientRect();
    const view = viewBounds();
    const place = menuPlacement(r, list.current.scrollHeight, view.top, view.bottom);
    const next: Box = { left: r.left, width: r.width, maxHeight: place.maxHeight };
    if (place.above) next.bottom = window.innerHeight - r.top + 4;
    else next.top = r.bottom + 4;
    setBox((b) => (b && b.left === next.left && b.width === next.width && b.top === next.top && b.bottom === next.bottom && b.maxHeight === next.maxHeight ? b : next));
  }, [open, items]);

  // Keep the highlighted choice in view inside a long list.
  useLayoutEffect(() => {
    const ul = list.current;
    if (!open || !box || !ul) return;
    const li = ul.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!li) return;
    // By hand, not scrollIntoView, so nothing outside the list moves (that would close it).
    if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight;
  }, [open, box, active]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node | null;
      if (t && (trigger.current?.contains(t) || list.current?.contains(t))) return;
      close();
    };
    const scrolled = (e: Event) => {
      if (list.current && e.target instanceof Node && list.current.contains(e.target)) return;
      close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', close);
    window.visualViewport?.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', close);
      window.visualViewport?.removeEventListener('resize', close);
    };
  }, [open, close]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const fresh = open ? items : read();
    const labels = fresh.map((o) => o.label);
    const now = fresh.findIndex((o) => o.value === value);
    const action = menuKey(e.key, open, active, now, labels, e.ctrlKey || e.metaKey || e.altKey);
    if (action.type === 'none') return;
    // Tab closes and lets focus move on; every other handled key stays with the menu.
    if (e.key !== 'Tab') e.preventDefault();
    setKeys(true);
    if (action.type === 'open') openAt(fresh, action.active);
    else if (action.type === 'move') setActive(action.active);
    else if (action.type === 'pick') pick(fresh[action.index]);
    else close();
  };

  const optionId = (i: number) => `${id}-option-${i}`;
  const shown = valueText ?? shownItems[current]?.label ?? '';

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`menu-trigger${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && box ? optionId(active) : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) close();
          else {
            setKeys(false);
            const fresh = read();
            openAt(fresh, fresh.findIndex((o) => o.value === value));
          }
        }}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (!list.current?.contains(e.relatedTarget as Node | null)) close();
        }}
      >
        <span className="menu-value">{shown}</span>
        <ChevronIcon />
      </button>
      {open
        ? createPortal(
            <ul
              ref={list}
              id={listId}
              role="listbox"
              aria-label={label}
              className={`menu-list${box?.bottom !== undefined ? ' is-above' : ''}${keys ? ' is-keys' : ''}`}
              style={box ? { left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.maxHeight } : { visibility: 'hidden', left: 0, top: 0 }}
              tabIndex={-1}
            >
              {items.map((o, i) => (
                <li
                  key={o.value}
                  id={optionId(i)}
                  data-index={i}
                  data-value={o.value}
                  role="option"
                  aria-selected={o.value === value}
                  className={`menu-option${i === active ? ' is-active' : ''}`}
                  // Keep focus on the button while the pointer picks.
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => {
                    setKeys(false);
                    if (i !== active) setActive(i);
                  }}
                  onClick={() => pick(o)}
                >
                  <span className="menu-tick" aria-hidden="true">
                    {o.value === value ? <CheckIcon /> : null}
                  </span>
                  <span className="menu-text">
                    <span className="menu-label">{o.label}</span>
                    {o.hint ? <span className="menu-hint">{o.hint}</span> : null}
                  </span>
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </>
  );
}

// The results scroll box rests on whole rows (scroll snapping in map.css). At the very bottom the resting
// place is wherever the content ends, which can leave a row cut in half under the headline; this adds just
// enough room after the last section (less than one row) for the bottom position to start on a row too.

import { useEffect, useState } from 'react';

/** The resting places, the same elements map.css gives a scroll-snap-align. */
export const SNAP_ROWS = '.results > *, .results summary, .results .rule-row, .results .check-row';

/** Returns a ref callback for the scroll box. */
export function useRowAlignedEnd(): (el: HTMLElement | null) => void {
  const [box, setBox] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      // Measured with the room already added taken off, so the box never shrinks under the reader.
      const room = parseFloat(box.style.getPropertyValue('--end-room')) || 0;
      const set = (px: number) => {
        if (px !== room) box.style.setProperty('--end-room', `${px}px`);
      };
      if (!box.querySelector('.results')) return set(0);
      const max = box.scrollHeight - box.clientHeight - room;
      if (max <= 0) return set(0);
      const pad = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
      const origin = box.getBoundingClientRect().top - box.scrollTop;
      let next = Infinity;
      for (const el of box.querySelectorAll<HTMLElement>(SNAP_ROWS)) {
        if (el.closest('[hidden], details:not([open]) > :not(summary)')) continue;
        const r = el.getBoundingClientRect();
        if (r.height === 0) continue;
        const at = r.top - origin - pad;
        if (at >= max - 0.5 && at < next) next = at;
      }
      set(Number.isFinite(next) && next - max > 0.5 ? Math.ceil(next - max) : 0);
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    const sizes = new ResizeObserver(later);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(box);
      for (const child of box.children) sizes.observe(child);
      later();
    };
    const children = new MutationObserver(watch);
    children.observe(box, { childList: true });
    watch();
    return () => {
      sizes.disconnect();
      children.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [box]);
  return setBox;
}

// Phone layout: the panels in a glass sheet over the lower part of the map, never all of it.

import type { ReactNode } from 'react';
import { ChevronIcon } from './icons';

export type SheetSize = 'peek' | 'full';

export const SHEET_PEEK_SHARE = 0.44;

interface Props {
  size: SheetSize;
  onSize(size: SheetSize): void;
  children: ReactNode;
}

export function BottomSheet({ size, onSize, children }: Props) {
  return (
    <section className={`sheet glass is-${size}`} aria-label="Plot inputs and results">
      <button
        type="button"
        className="sheet-handle"
        onClick={() => onSize(size === 'peek' ? 'full' : 'peek')}
        aria-expanded={size === 'full'}
        aria-label={size === 'peek' ? 'Expand the panel' : 'Show more of the map'}
      >
        <span className="sheet-grip" aria-hidden="true" />
        <ChevronIcon />
      </button>
      <div className="sheet-body">{children}</div>
    </section>
  );
}

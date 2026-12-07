// Phone layout: the panels in a glass sheet over the lower part of the map, never all of it. Lowered,
// the sheet shows its top: the headline figures and the rule buttons.

import { useRef, type ReactNode } from 'react';
import { ChevronIcon } from './icons';

export type SheetSize = 'peek' | 'full';

export const SHEET_PEEK_SHARE = 0.44;

interface Props {
  size: SheetSize;
  onSize(size: SheetSize): void;
  children: ReactNode;
}

export function BottomSheet({ size, onSize, children }: Props) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <section className={`sheet glass is-${size}`} aria-label="Plot inputs and results">
      <button
        type="button"
        className="sheet-handle"
        onClick={() => {
          if (size === 'full') body.current?.scrollTo({ top: 0 });
          onSize(size === 'peek' ? 'full' : 'peek');
        }}
        aria-expanded={size === 'full'}
        aria-label={size === 'peek' ? 'Expand the panel' : 'Show more of the map'}
      >
        <span className="sheet-grip" aria-hidden="true" />
        <ChevronIcon />
      </button>
      <div className="sheet-body" ref={body} id="inputs" tabIndex={-1}>
        {children}
      </div>
    </section>
  );
}

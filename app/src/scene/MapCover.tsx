// Stands in for the map until its first frame: the theme's ground colour and "Loading the map", centred in
// the part of the map the panels leave in view.

import type { Padding } from './MapController';

/** `fading`: the map has drawn; the cover fades out and is then removed. */
export function MapCover({ fading, padding }: { fading: boolean; padding?: Padding }) {
  const style = padding ? { padding: `${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px` } : undefined;
  return (
    <div className={`map-cover${fading ? ' is-fading' : ''}`} style={style} role="status" aria-hidden={fading || undefined}>
      <p className="map-cover-text">{fading ? '' : 'Loading the map'}</p>
    </div>
  );
}

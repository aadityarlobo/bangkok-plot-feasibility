// The map's first drawn frame: until then the canvas can show black on a phone, so a cover in the theme's
// ground colour stands in for it (MapCover).

/** The part of a MapLibre map this needs: its 'load' event, fired once the first full frame is drawn. */
export interface FirstFrameSource {
  loaded(): boolean;
  once(type: 'load', listener: () => void): unknown;
  off(type: 'load', listener: () => void): unknown;
}

/** Calls `done` once the map has drawn its first frame (at once if it already has). Returns a cancel. */
export function whenFirstFrame(map: FirstFrameSource, done: () => void): () => void {
  if (map.loaded()) {
    done();
    return () => {};
  }
  const onLoad = () => done();
  map.once('load', onLoad);
  return () => map.off('load', onLoad);
}

/** The cover's fade out, ms; at once with reduced motion (base.css). Matches .map-cover's transition. */
export const COVER_FADE_MS = 200;

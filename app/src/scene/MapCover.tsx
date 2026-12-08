// Stands in for the map until its first frame: the theme's ground colour and "Loading the map".

/** `fading`: the map has drawn; the cover fades out and is then removed. */
export function MapCover({ fading }: { fading: boolean }) {
  return (
    <div className={`map-cover${fading ? ' is-fading' : ''}`} role="status" aria-hidden={fading || undefined}>
      <p className="map-cover-text">{fading ? '' : 'Loading the map'}</p>
    </div>
  );
}

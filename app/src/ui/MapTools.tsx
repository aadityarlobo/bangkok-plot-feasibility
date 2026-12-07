// Camera controls over the map: zoom, north, reset view, and the 2D or 3D view.

import type { MapController } from '../scene/MapController';
import { useCaseStore } from '../state/store';
import { CompassIcon, FrameIcon, MinusIcon, PlusIcon } from './icons';

export function MapTools({ controller }: { controller: MapController | null }) {
  const dimension = useCaseStore((s) => s.dimension);
  const setDimension = useCaseStore((s) => s.setDimension);
  return (
    <div className="map-tools glass" role="toolbar" aria-label="Map view">
      <button type="button" className="icon-button" onClick={() => controller?.zoomBy(1)} aria-label="Zoom in" title="Zoom in">
        <PlusIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.zoomBy(-1)} aria-label="Zoom out" title="Zoom out">
        <MinusIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.resetNorth()} aria-label="Face north" title="Face north">
        <CompassIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.resetView()} aria-label="Reset view" title="Reset view">
        <FrameIcon />
      </button>
      <button
        type="button"
        className="icon-button is-text"
        onClick={() => setDimension(dimension === '3d' ? '2d' : '3d')}
        aria-label={dimension === '3d' ? 'Switch to the 2D view' : 'Switch to the 3D view'}
        title={dimension === '3d' ? 'Switch to 2D' : 'Switch to 3D'}
      >
        {dimension === '3d' ? '2D' : '3D'}
      </button>
    </div>
  );
}

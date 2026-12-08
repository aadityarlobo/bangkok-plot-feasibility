// Camera controls over the map: zoom, turn left and right, north, reset view, and the 2D or 3D view. On a phone the theme
// switch lives here too, since the sheet has no title bar.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { MapController } from '../scene/MapController';
import { useCaseStore } from '../state/store';
import type { Theme } from '../state/theme';
import { TURN_STEP } from '../scene/MapController';
import { CompassIcon, FrameIcon, MinusIcon, MoonIcon, PlusIcon, SunIcon, TurnLeftIcon, TurnRightIcon } from './icons';

export function MapTools({ controller, theme }: { controller: MapController | null; theme: Theme | null }) {
  const dimension = useCaseStore((s) => s.dimension);
  const setDimension = useCaseStore((s) => s.setDimension);
  const setTheme = useCaseStore((s) => s.setTheme);
  return (
    <div className="map-tools glass" role="toolbar" aria-label="Map view">
      <button type="button" className="icon-button" onClick={() => controller?.zoomBy(1)} aria-label="Zoom in" title="Zoom in">
        <PlusIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.zoomBy(-1)} aria-label="Zoom out" title="Zoom out">
        <MinusIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.turnBy(-TURN_STEP)} aria-label="Turn left" title="Turn left">
        <TurnLeftIcon />
      </button>
      <button type="button" className="icon-button" onClick={() => controller?.turnBy(TURN_STEP)} aria-label="Turn right" title="Turn right">
        <TurnRightIcon />
      </button>
      <Compass controller={controller} />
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
      {theme ? (
        <button type="button" className="icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      ) : null}
    </div>
  );
}

/** Degrees of turn per pixel the compass is dragged across, and of tilt per pixel dragged up or down. */
const COMPASS_TURN = 0.5;
const COMPASS_TILT = 0.3;
/** A press that moves less than this, px, is a click: face north. */
const COMPASS_CLICK = 4;

/**
 * The compass: its needle points north. A press faces north; a drag across turns the view about the plot and
 * a drag up or down tilts it, for anyone without a right button.
 */
function Compass({ controller }: { controller: MapController | null }) {
  const [bearing, setBearing] = useState(0);
  const drag = useRef<{ x: number; y: number; sx: number; sy: number; moved: boolean } | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!controller) return;
    const map = controller.map;
    const update = () => setBearing(map.getBearing());
    update();
    map.on('rotate', update);
    return () => {
      map.off('rotate', update);
    };
  }, [controller]);
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!controller || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || !controller) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < COMPASS_CLICK) return;
      d.moved = true;
      controller.compassTurn(0, 0, 'start');
    }
    controller.compassTurn((e.clientX - d.x) * COMPASS_TURN, (d.y - e.clientY) * COMPASS_TILT, 'move');
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    moved.current = !!d?.moved;
    if (d?.moved) controller?.compassTurn(0, 0, 'end');
  };
  return (
    <button
      type="button"
      className="icon-button map-compass"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={() => {
        // A drag ends in a click too: only a press that did not move faces north.
        if (moved.current) moved.current = false;
        else controller?.resetNorth();
      }}
      aria-label="Face north. Drag to turn the view"
      title="Face north. Drag to turn"
    >
      <span className="map-compass-needle" style={{ transform: `rotate(${-bearing}deg)` }}>
        <CompassIcon />
      </span>
    </button>
  );
}

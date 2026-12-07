// The screen: the map edge to edge, with the panels floating over it as glass cards.

import { useEffect, useMemo, useState } from 'react';
import type { MapController, Padding } from '../scene/MapController';
import { MapView } from '../scene/MapView';
import { useCaseStore } from '../state/store';
import { useUrlSync } from '../state/useUrlSync';
import { BottomSheet, SHEET_PEEK_SHARE, type SheetSize } from './BottomSheet';
import { DrawBar } from './DrawBar';
import { InputsPanel } from './InputsPanel';
import { LinkNote } from './LinkNote';
import { LoadScreen } from './LoadScreen';
import { MapTools } from './MapTools';
import { PanelHeader } from './PanelHeader';
import { PanelTabs } from './PanelTabs';
import { ResultsPanel } from './ResultsPanel';
import { Headline } from './Headline';
import { SourcesBar, SourcesPanel } from './Sources';
import { Summary } from './SummaryDoc';
import { useEngine } from './useEngine';
import { useResultsScene } from './useResultsScene';
import { useLayout, type Layout } from './useLayout';
import { useShortcuts } from './useShortcuts';
import { useSiteLoader } from './useSiteLoader';
import { useTheme } from './useTheme';

const PANEL = 372;
const MARGIN = 16;

function paddingFor(layout: Layout, sheet: SheetSize): Padding {
  const side = PANEL + MARGIN * 2;
  if (layout === 'wide') return { top: MARGIN, left: side, right: side, bottom: 72 };
  if (layout === 'medium') return { top: MARGIN, left: side, right: 84, bottom: 72 };
  const share = sheet === 'peek' ? SHEET_PEEK_SHARE : 0.86;
  return { top: MARGIN, left: MARGIN, right: 72, bottom: Math.round(window.innerHeight * share) };
}

export function App() {
  const theme = useTheme();
  const layout = useLayout();
  const load = useSiteLoader();
  const [controller, setController] = useState<MapController | null>(null);
  const [sheet, setSheet] = useState<SheetSize>('peek');
  const bundle = load.status === 'ready' ? load.bundle : null;
  const padding = useMemo(() => paddingFor(layout, sheet), [layout, sheet]);

  useEffect(() => {
    if (bundle) useCaseStore.getState().setSite(bundle.site);
  }, [bundle]);
  useUrlSync(bundle ? bundle.meta.fetchedAt : null);
  useShortcuts();
  useEngine(bundle ? bundle.site : null);
  useResultsScene(controller);

  const results = <ResultsPanel bundle={bundle} />;
  const head = (
    <>
      <PanelHeader theme={theme} />
      <LinkNote />
    </>
  );

  return (
    <div className={`app is-${layout}`}>
      <MapView bundle={bundle} theme={theme} padding={padding} onController={setController} />

      {layout === 'phone' ? (
        <BottomSheet size={sheet} onSize={setSheet}>
          {head}
          <Headline />
          <PanelTabs inputs={<InputsPanel />} results={results} />
          <SourcesBar meta={bundle?.meta ?? null} compact />
        </BottomSheet>
      ) : (
        <aside className="panel panel-left glass" aria-label="Plot inputs">
          {head}
          {layout === 'wide' ? null : <Headline />}
          <div className="panel-scroll">{layout === 'wide' ? <InputsPanel /> : <PanelTabs inputs={<InputsPanel />} results={results} />}</div>
        </aside>
      )}
      {layout === 'wide' ? (
        <aside className="panel panel-right glass" aria-label="Rules and designs">
          <Headline />
          <div className="panel-scroll">{results}</div>
        </aside>
      ) : null}

      <MapTools controller={controller} />
      <DrawBar />
      {layout === 'phone' ? (
        <p className="map-credit glass">© OpenStreetMap, OpenFreeMap, BMA</p>
      ) : (
        <SourcesBar meta={bundle?.meta ?? null} />
      )}
      <SourcesPanel meta={bundle?.meta ?? null} />
      <Summary bundle={bundle} />
      <LoadScreen load={load} />
    </div>
  );
}

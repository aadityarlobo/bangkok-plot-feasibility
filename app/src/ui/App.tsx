// The screen: the map edge to edge, with the panels floating over it as glass cards. The panels come
// first in the page, so the keyboard reaches them before the map's corner handles.

import { useEffect, useMemo, useState } from 'react';
import type { MapController, Padding } from '../scene/MapController';
import { MapView } from '../scene/MapView';
import { useCaseStore } from '../state/store';
import { useResultsStore } from '../state/results';
import { useViewStore } from '../state/view';
import { usePanels } from '../state/panels';
import { usePending } from '../state/pending';
import { PanelLeftIcon, PanelRightIcon } from './icons';
import { AssistBar } from '../assist/AssistBar';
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
import { RuleChips } from './RuleFocus';
import { SourcesBar, SourcesPanel } from './Sources';
import { Summary } from './SummaryDoc';
import { useEngine } from './useEngine';
import { useResultsScene } from './useResultsScene';
import { useLayout, type Layout } from './useLayout';
import { useRowAlignedEnd } from './useRowAlignedEnd';
import { useShortcuts } from './useShortcuts';
import { useSiteLoader } from './useSiteLoader';
import { useTheme } from './useTheme';

const PANEL = 372;
const MARGIN = 16;
/** Phone: the band under the map credit kept for the first-use orbit tip (map.css .is-orbit-tip), px. */
const PHONE_TIP_BAND = 48;
/** The collapsed "say it or type it" bar and its gap (assist.css), kept clear of the framed plot, px. */
const ASSIST_BAND = 76;

/** A folded panel leaves only its 44 px button at the edge. */
const FOLDED = 44 + MARGIN * 2;

function paddingFor(layout: Layout, sheet: SheetSize, rightPanel: boolean, tipBand: boolean, leftFolded: boolean, rightFolded: boolean): Padding {
  const side = PANEL + MARGIN * 2;
  const left = leftFolded ? FOLDED : side;
  if (layout === 'wide')
    return {
      top: MARGIN,
      left,
      right: rightPanel && !rightFolded ? side : 84,
      bottom: ASSIST_BAND,
    };
  if (layout === 'medium') return { top: MARGIN, left, right: 84, bottom: ASSIST_BAND };
  const share = sheet === 'peek' ? SHEET_PEEK_SHARE : 0.86;
  // Until the orbit tip is over, the plot is framed below it, so the tip never covers the plot or design.
  return {
    top: 64 + (tipBand ? PHONE_TIP_BAND : 0),
    left: MARGIN,
    right: 72,
    bottom: Math.round(window.innerHeight * share) + (sheet === 'peek' ? ASSIST_BAND : 0),
  };
}

export function App() {
  const theme = useTheme();
  const layout = useLayout();
  const inputsBox = useRowAlignedEnd();
  const resultsBox = useRowAlignedEnd();
  const load = useSiteLoader();
  const [controller, setController] = useState<MapController | null>(null);
  const [sheet, setSheet] = useState<SheetSize>('peek');
  const closed = useCaseStore((s) => s.inputs.plot.length >= 3);
  const hasResult = useResultsStore((s) => s.result?.tracks != null);
  const bundle = load.status === 'ready' ? load.bundle : null;
  const ready = bundle !== null;
  const tipBand = useViewStore((s) => !s.orbitTipDone);
  const leftFolded = usePanels((s) => s.leftFolded);
  const rightFolded = usePanels((s) => s.rightFolded);
  const setFolded = usePanels((s) => s.setFolded);
  const padding = useMemo(() => paddingFor(layout, sheet, closed, tipBand, leftFolded, rightFolded), [layout, sheet, closed, tipBand, leftFolded, rightFolded]);
  const showRight = layout === 'wide' && closed;

  useEffect(() => {
    if (bundle) {
      useCaseStore.getState().setSite(bundle.site);
      usePending.getState().setReady('site');
    }
  }, [bundle]);
  useUrlSync(bundle ? bundle.meta.fetchedAt : null);
  useShortcuts();
  useEngine(bundle ? bundle.site : null);
  useResultsScene(controller);

  return (
    <div className={`app is-${layout} sheet-${sheet}${closed ? ' has-plot' : ' no-plot'}${layout !== 'phone' && leftFolded ? ' left-folded' : ''}${showRight && rightFolded ? ' right-folded' : ''}`}>
      <a className="skip-link" href={layout === 'wide' && closed ? '#results' : '#inputs'}>
        {layout === 'wide' && closed ? 'Skip to the results' : 'Skip to the inputs'}
      </a>

      {layout === 'phone' ? (
        <BottomSheet size={sheet} onSize={setSheet}>
          <LinkNote />
          <Headline />
          {closed && hasResult ? (
            <div className="sheet-chips">
              <RuleChips />
            </div>
          ) : null}
          <PanelTabs inputs={<InputsPanel ready={ready} />} results={<ResultsPanel bundle={bundle} chips={false} />} hasResults={closed} />
          <SourcesBar meta={bundle?.meta ?? null} compact />
        </BottomSheet>
      ) : (
        <aside className="panel panel-left glass" aria-label="Plot inputs" hidden={leftFolded}>
          <PanelHeader theme={theme} onFold={() => setFolded('left', true)} />
          <LinkNote />
          {layout === 'wide' ? null : <Headline />}
          <div className="panel-scroll" id="inputs" tabIndex={-1} ref={inputsBox}>
            {layout === 'wide' ? <InputsPanel ready={ready} /> : <PanelTabs inputs={<InputsPanel ready={ready} />} results={<ResultsPanel bundle={bundle} />} hasResults={closed} />}
          </div>
        </aside>
      )}
      {layout !== 'phone' && leftFolded ? (
        <button type="button" className="icon-button panel-unfold panel-unfold-left glass" onClick={() => setFolded('left', false)} aria-label="Show the plot inputs" title="Show the plot inputs">
          <PanelLeftIcon />
        </button>
      ) : null}
      {showRight && rightFolded ? (
        <button
          type="button"
          className="icon-button panel-unfold panel-unfold-right glass"
          onClick={() => setFolded('right', false)}
          aria-label="Show the rules and designs"
          title="Show the rules and designs"
        >
          <PanelRightIcon />
        </button>
      ) : null}
      {showRight ? (
        <aside className="panel panel-right glass" aria-label="Rules and designs" hidden={rightFolded}>
          <div className="panel-fold-row">
            <button type="button" className="icon-button panel-fold" onClick={() => setFolded('right', true)} aria-label="Hide the rules and designs" title="Hide this panel">
              <PanelRightIcon />
            </button>
          </div>
          <Headline />
          <div className="panel-scroll" id="results" tabIndex={-1} ref={resultsBox}>
            <ResultsPanel bundle={bundle} />
          </div>
        </aside>
      ) : null}

      <MapTools controller={controller} theme={layout === 'phone' ? theme : null} />
      <DrawBar />
      <AssistBar bundle={bundle} layout={layout} theme={theme} sheetFull={sheet === 'full'} />
      {layout === 'phone' ? <p className="map-credit glass">© OpenStreetMap, OpenFreeMap, BMA</p> : <SourcesBar meta={bundle?.meta ?? null} credit />}
      <MapView bundle={bundle} theme={theme} padding={padding} onController={setController} />
      <SourcesPanel meta={bundle?.meta ?? null} />
      <Summary bundle={bundle} />
      <LoadScreen load={load} />
    </div>
  );
}

// Joins the case inputs to the engine worker. Every input change (every frame of a corner drag included)
// asks for a new evaluation; at most one is in flight, and when it returns the newest inputs are sent
// next, so results follow a long drag instead of waiting for it to stop. The answer for older inputs is
// shown greyed; it is never shown as current. Pushes go through the worker too.

import { useEffect } from 'react';
import { createEngineClient } from '../engine';
import type { CaseInputs, SiteData } from '../types';
import { resolveCase } from '../data/resolve';
import { useCaseStore } from '../state/store';
import { useResultsStore } from '../state/results';

/** A result older than the input is greyed after this long, so quick answers never flicker. */
export const STALE_AFTER_MS = 150;
export const PUSH_RESET_NOTE = 'An input changed, so the push was reset to the offered design.';

export function useEngine(site: SiteData | null): void {
  useEffect(() => {
    if (!site) return;
    const client = createEngineClient();
    client.setSite({ zone: site.zone, neighbours: site.neighbours, stations: site.stations });
    const results = useResultsStore.getState;
    let inFlight = false;
    let dirty = false;
    let staleTimer: number | undefined;
    let disposed = false;

    const send = () => {
      if (inFlight) {
        dirty = true;
        return;
      }
      const inputs = useCaseStore.getState().inputs;
      dirty = false;
      if (inputs.plot.length === 0) {
        results().clear();
        return;
      }
      inFlight = true;
      client.evaluate(resolveCase(inputs, site)).then((r) => {
        inFlight = false;
        if (disposed) return;
        const current = useCaseStore.getState().inputs === inputs;
        if (r) {
          if (r.status === 'ok') {
            const now = current && !dirty;
            results().applyResult(r, inputs, now, now && !useCaseStore.getState().dragging);
            if (current) window.clearTimeout(staleTimer);
          } else if (current) {
            results().applyProblems(r.problems);
          }
        }
        if (dirty || !current) send();
      });
    };

    const onInputs = (inputs: CaseInputs, prev: CaseInputs | null) => {
      window.clearTimeout(staleTimer);
      staleTimer = window.setTimeout(() => {
        if (useResultsStore.getState().resultFor !== useCaseStore.getState().inputs) results().markStale();
      }, STALE_AFTER_MS);
      if (prev && inputs !== prev && results().push) results().resetPush(PUSH_RESET_NOTE);
      send();
    };

    onInputs(useCaseStore.getState().inputs, null);
    const offCase = useCaseStore.subscribe((s, prev) => {
      // A new plot (drawn, example, link) starts on the design with the most floor area, not the old pick.
      if (s.plotSerial !== prev.plotSerial) results().startFresh();
      if (s.inputs !== prev.inputs) onInputs(s.inputs, prev.inputs);
    });

    // Pushes: one request per change of the push controls; a superseded one resolves to null and is ignored.
    const offResults = useResultsStore.subscribe((s, prev) => {
      if (s.push === prev.push || !s.push || !s.result || !s.selected) return;
      const push = s.push;
      client.push(s.result, s.selected, push).then((d) => {
        if (disposed) return;
        if (d !== null || useResultsStore.getState().push === push) results().applyPushed(d, push);
      });
    });

    return () => {
      disposed = true;
      offCase();
      offResults();
      window.clearTimeout(staleTimer);
      client.dispose();
    };
  }, [site]);
}

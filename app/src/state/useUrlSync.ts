// Two-way sync between the store and the URL hash, without reloads.
// Reads the hash once the site data is ready; writes at most every 400 ms (browsers limit
// replaceState calls) and never mid-drag; follows a hash pasted into the address bar.

import { useEffect } from 'react';
import { DEFAULT_INPUTS } from '../types';
import { resolveEdges } from '../data/resolve';
import { useCaseStore } from './store';
import { decodeHash, encodeCase, inputsFromLink } from './urlHash';

const WRITE_DELAY_MS = 400;

function dateOf(iso: string | null): string {
  return iso ? iso.slice(0, 10) : 'unknown';
}

export function useUrlSync(dataFetchedAt: string | null): void {
  const site = useCaseStore((s) => s.site);

  useEffect(() => {
    if (!site) return;
    const dataVersion = dateOf(dataFetchedAt);
    let written = '';
    let timer: number | undefined;

    const open = (hash: string) => {
      const decoded = decodeHash(hash);
      if (!decoded) return;
      const store = useCaseStore.getState();
      if (!decoded.ok) {
        store.loadCase({ ...DEFAULT_INPUTS }, decoded.reason);
        return;
      }
      const { link } = decoded;
      const note = link.dataVersion !== dataVersion
        ? `This link was made with site data from ${link.dataVersion || 'an unknown date'}. Its edge kinds and road widths were kept as they were.`
        : null;
      store.loadCase(inputsFromLink(link, site), note);
    };

    const write = () => {
      const s = useCaseStore.getState();
      const hash = `#${encodeCase(s.inputs, resolveEdges(s.inputs, site), dataVersion)}`;
      if (hash !== written && hash !== window.location.hash) {
        history.replaceState(history.state, '', hash);
      }
      written = hash;
    };

    open(window.location.hash);
    write();

    const unsubscribe = useCaseStore.subscribe((s, prev) => {
      if (s.inputs === prev.inputs && s.dragging === prev.dragging) return;
      window.clearTimeout(timer);
      if (!s.dragging) timer = window.setTimeout(write, WRITE_DELAY_MS);
    });
    const onHashChange = () => {
      if (window.location.hash !== written) {
        open(window.location.hash);
        write();
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [site, dataFetchedAt]);
}

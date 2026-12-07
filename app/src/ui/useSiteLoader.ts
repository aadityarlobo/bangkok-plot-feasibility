// Loads the site data once, with progress, a plain error message and a retry.

import { useCallback, useEffect, useState } from 'react';
import { loadSite, LoadError, type LoadProgress, type SiteBundle } from '../data/load';

export type SiteLoad =
  | { status: 'loading'; progress: LoadProgress }
  | { status: 'failed'; message: string; retry(): void }
  | { status: 'ready'; bundle: SiteBundle };

const START: SiteLoad = { status: 'loading', progress: { fraction: 0, bytes: 0 } };

export function useSiteLoader(): SiteLoad {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SiteLoad>(START);
  const retry = useCallback(() => {
    setState(START);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    loadSite((progress) => setState({ status: 'loading', progress }), abort.signal).then(
      (bundle) => setState({ status: 'ready', bundle }),
      (e: unknown) => {
        if (abort.signal.aborted) return;
        const message = e instanceof LoadError ? e.message : 'Something went wrong while reading the site data.';
        setState({ status: 'failed', message, retry });
      },
    );
    return () => abort.abort();
  }, [attempt, retry]);

  return state;
}

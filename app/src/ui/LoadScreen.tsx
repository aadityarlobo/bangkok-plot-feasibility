// Shown until the site data is ready: progress, or what failed and a retry.

import type { SiteLoad } from './useSiteLoader';
import { AlertIcon } from './icons';

export function LoadScreen({ load }: { load: SiteLoad }) {
  if (load.status === 'ready') return null;
  return (
    <div className="load-screen">
      <div className="load-card glass" role={load.status === 'failed' ? 'alert' : 'status'}>
        {load.status === 'loading' ? (
          <>
            <p className="load-title">Loading the site data</p>
            <div className="progress" role="progressbar" aria-label="Site data loaded" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(load.progress.fraction * 100)}>
              <span style={{ transform: `scaleX(${load.progress.fraction})` }} />
            </div>
            <p className="load-sub num">
              {load.progress.bytes >= 100_000 ? `${(load.progress.bytes / 1_048_576).toFixed(1)} MB of buildings, roads and zones` : 'Buildings, roads and zones'}
            </p>
          </>
        ) : (
          <>
            <p className="load-title message is-fail">
              <AlertIcon />
              <span>The site data could not be loaded.</span>
            </p>
            <p className="load-sub">{load.message}</p>
            <button type="button" className="button is-primary" onClick={load.retry}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}

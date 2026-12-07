// Where the data comes from, with the city's terms as they stand: no published licence.

import type { SiteMeta } from '../data/parse';
import { formatWhole } from '../data/units';

const dateText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }) : 'an unknown date';

const count = (n: number | null, word: string) => (n === null ? null : `${formatWhole(n)} ${word}`);

export function SourcesText({ meta }: { meta: SiteMeta | null }) {
  const counts = meta ? [count(meta.buildings, 'buildings'), count(meta.roads, 'roads'), count(meta.stations, 'stations')].filter(Boolean).join(', ') : null;
  return (
    <>
      <span>
        Site data: Bangkok Metropolitan Administration, Department of City Planning and Urban Development
        {meta ? `, fetched ${dateText(meta.fetchedAt)}${counts ? ` (${counts})` : ''}` : ''}. The city publishes no licence for this data; the app ships
        outlines, heights and road widths only.
      </span>{' '}
      <span>
        Map:{' '}
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>,{' '}
        <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">OpenMapTiles</a>,{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>.
      </span>
    </>
  );
}

export function SourcesBar({ meta }: { meta: SiteMeta | null }) {
  return (
    <footer className="sources glass">
      <p>
        <SourcesText meta={meta} />
      </p>
    </footer>
  );
}

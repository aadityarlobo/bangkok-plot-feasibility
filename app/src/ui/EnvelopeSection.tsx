// The space a building may fill: which track is drawn, why a track is not allowed, its key figures,
// and what the map shows.

import type { TrackId } from '../engine';
import { useResultsStore, type MapShow } from '../state/results';
import { Segmented } from './controls/Segmented';
import { AlertIcon } from './icons';
import { trackView, TRACK_LABEL } from './view/model';

const SHOW: { value: MapShow; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'space', label: 'Allowed space' },
  { value: 'design', label: 'Design' },
];

export function EnvelopeSection() {
  const result = useResultsStore((s) => s.result);
  const track = useResultsStore((s) => s.track);
  const mapShow = useResultsStore((s) => s.mapShow);
  const s = useResultsStore.getState;
  if (!result?.tracks) return null;
  const t = trackView(result.tracks[track]);
  const options = (['tower', 'lowrise'] as const).map((id) => ({ value: id, label: `${TRACK_LABEL[id]}${result.tracks?.[id].allowed ? '' : ', not allowed'}` }));
  return (
    <section className="section" aria-labelledby="space-heading">
      <div className="section-head">
        <h2 id="space-heading" className="section-title">Allowed space</h2>
      </div>
      <Segmented<TrackId>
        legend="Track"
        value={track}
        options={options}
        onChange={(v) => s().setTrack(v)}
        hint="Tower: 23 m or taller, or 10,000 sq m or more. Low-rise: under both. Each has its own setbacks."
      />
      {t.allowed ? (
        <dl className="facts num">
          {t.facts.map((f) => (
            <div key={f.label} className="fact" title={f.hint}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="message is-fail" role="status">
          <AlertIcon />
          <span>{t.reasons.join(' ') || `The ${t.label.toLowerCase()} track is not allowed on this plot.`} Nothing is drawn for it.</span>
        </p>
      )}
      <Segmented<MapShow> legend="The map shows" value={mapShow} options={SHOW} onChange={(v) => s().setMapShow(v)} />
      <ul className="map-key" aria-label="Map key">
        <li><span className="key-swatch is-envelope" aria-hidden="true" />Allowed space, floor by floor</li>
        <li><span className="key-swatch is-cut" aria-hidden="true" />Floors cut by the height slope</li>
        <li><span className="key-swatch is-cap" aria-hidden="true" />Level where the floor area cap is reached</li>
        <li><span className="key-swatch is-plate" aria-hidden="true" />Ground plate after open space</li>
        <li><span className="key-swatch is-floors" aria-hidden="true" />Selected design, one plate per floor</li>
        <li><span className="key-swatch is-lane" aria-hidden="true" />Fire lane; lighter blue: planted ground</li>
      </ul>
    </section>
  );
}

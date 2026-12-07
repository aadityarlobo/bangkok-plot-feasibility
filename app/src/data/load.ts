// Loads the baked site files from public/data, with byte progress and a plain error per file.

import type { LngLat, SiteData } from '../types';
import {
  DataError,
  parseBuildings,
  parseMeta,
  parseNeighbours,
  parseRoadAreas,
  parseRoads,
  parseStations,
  parseZone,
  type SiteMeta,
} from './parse';

/** Everything the app draws: the shared site data plus display-only extras. */
export interface SiteBundle {
  site: SiteData;
  roadAreas: LngLat[][][];
  meta: SiteMeta;
}

export interface LoadProgress {
  /** 0 to 1. */
  fraction: number;
  bytes: number;
}

const FILES = ['zone', 'neighbours', 'roads', 'buildings', 'stations', 'road_areas', 'meta'] as const;
type FileName = (typeof FILES)[number];

const LABELS: Record<FileName, string> = {
  zone: 'the zone outline',
  neighbours: 'the neighbouring zones',
  roads: 'the roads',
  buildings: 'the buildings',
  stations: 'the rail stations',
  road_areas: 'the road surfaces',
  meta: 'the data summary',
};

export class LoadError extends Error {}

async function readJson(name: FileName, signal: AbortSignal, onBytes: (loaded: number, total: number | null) => void): Promise<unknown> {
  const url = `${import.meta.env.BASE_URL}data/${name}.json`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new LoadError(`Could not reach the server for ${LABELS[name]}.`);
  }
  if (!res.ok) throw new LoadError(`The server did not return ${LABELS[name]} (status ${res.status}).`);
  // Content-Length is the compressed size when the response is encoded, so it is only a total when it is not.
  const length = Number(res.headers.get('content-length'));
  const total = !res.headers.get('content-encoding') && length > 0 ? length : null;
  const body = res.body;
  let text: string;
  if (body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parts: string[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      loaded += value.byteLength;
      parts.push(decoder.decode(value, { stream: true }));
      onBytes(loaded, total);
    }
    parts.push(decoder.decode());
    text = parts.join('');
  } else {
    text = await res.text();
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new LoadError(`${LABELS[name]} could not be read: the file is damaged.`);
  }
}

export async function loadSite(onProgress: (p: LoadProgress) => void, signal: AbortSignal): Promise<SiteBundle> {
  const state = FILES.map(() => ({ loaded: 0, total: null as number | null, done: false }));
  const report = () => {
    const bytes = state.reduce((s, f) => s + f.loaded, 0);
    const allKnown = state.every((f) => f.total !== null);
    const fraction = allKnown
      ? bytes / state.reduce((s, f) => s + (f.total ?? 0), 0)
      : state.filter((f) => f.done).length / state.length;
    onProgress({ fraction: Math.min(1, fraction), bytes });
  };
  const raw = await Promise.all(
    FILES.map(async (name, i) => {
      const json = await readJson(name, signal, (loaded, total) => {
        state[i].loaded = loaded;
        state[i].total = total;
        report();
      });
      state[i].done = true;
      report();
      return json;
    }),
  );
  const [zone, neighbours, roads, buildings, stations, roadAreas, meta] = raw;
  try {
    return {
      site: {
        zone: parseZone(zone),
        neighbours: parseNeighbours(neighbours),
        roads: parseRoads(roads),
        buildings: parseBuildings(buildings),
        stations: parseStations(stations),
      },
      roadAreas: parseRoadAreas(roadAreas),
      meta: parseMeta(meta),
    };
  } catch (e) {
    if (e instanceof DataError) throw new LoadError(e.message);
    throw e;
  }
}

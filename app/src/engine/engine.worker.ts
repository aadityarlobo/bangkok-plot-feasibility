// Web Worker running the engine (SPEC 15.K). Create it with
//   new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
// or use createEngineClient() from ./client, which adds "latest request wins".

import type { EngineSite } from '../types';
import { evaluate } from './evaluate';
import { pushDesign } from './push';
import type { WorkerRequest, WorkerResponse } from './protocol';
import { handleRequest } from './worker-core';

interface WorkerScope {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
}

const scope = self as unknown as WorkerScope;
let site: EngineSite | null = null;

scope.onmessage = (ev) => {
  const out = handleRequest(ev.data, site, evaluate, pushDesign);
  site = out.site;
  if (out.response) scope.postMessage(out.response);
};

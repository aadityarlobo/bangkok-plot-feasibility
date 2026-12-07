// UI-side wrapper for the engine worker: at most one request of each kind in flight, and the latest
// request wins. A superseded request resolves to null, so the UI never draws stale numbers.

import type { EngineInput, EngineSite } from '../types';
import type { WorkerRequest, WorkerResponse } from './protocol';
import type { Design, DesignId, EngineResult, PushRequest } from './types';

/** The part of Worker the client uses (lets tests pass a fake). */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  onmessage: ((ev: MessageEvent<WorkerResponse>) => void) | null;
  terminate(): void;
}

interface Pending<T> {
  id: number;
  resolve: (v: T | null) => void;
}

interface Lane<Req, Res> {
  inFlight: Pending<Res> | null;
  queued: { req: Req; pending: Pending<Res> } | null;
}

export interface EngineClient {
  setSite(site: EngineSite): void;
  evaluate(input: EngineInput): Promise<EngineResult | null>;
  push(result: EngineResult, designId: DesignId, push: PushRequest): Promise<Design | null>;
  dispose(): void;
}

export function createEngineClient(makeWorker?: () => WorkerLike): EngineClient {
  const worker: WorkerLike = makeWorker ? makeWorker() : (new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
  let nextId = 1;
  const evalLane: Lane<EngineInput, EngineResult> = { inFlight: null, queued: null };
  const pushLane: Lane<{ result: EngineResult; designId: DesignId; push: PushRequest }, Design> = { inFlight: null, queued: null };

  const sendEval = (req: EngineInput, pending: Pending<EngineResult>): void => {
    evalLane.inFlight = pending;
    worker.postMessage({ kind: 'evaluate', id: pending.id, input: req });
  };
  const sendPush = (req: { result: EngineResult; designId: DesignId; push: PushRequest }, pending: Pending<Design>): void => {
    pushLane.inFlight = pending;
    worker.postMessage({ kind: 'push', id: pending.id, ...req });
  };

  function settle<Req, Res>(lane: Lane<Req, Res>, id: number, value: Res | null, send: (r: Req, p: Pending<Res>) => void): void {
    if (!lane.inFlight || lane.inFlight.id !== id) return;
    const done = lane.inFlight;
    lane.inFlight = null;
    if (lane.queued) {
      // A newer request is waiting: this answer is stale.
      done.resolve(null);
      const q = lane.queued;
      lane.queued = null;
      send(q.req, q.pending);
    } else done.resolve(value);
  }

  worker.onmessage = (ev) => {
    const msg = ev.data;
    if (msg.kind === 'evaluate') settle(evalLane, msg.id, msg.result, sendEval);
    else if (msg.kind === 'push') settle(pushLane, msg.id, msg.design, sendPush);
    else {
      settle(evalLane, msg.id, null, sendEval);
      settle(pushLane, msg.id, null, sendPush);
    }
  };

  function request<Req, Res>(lane: Lane<Req, Res>, req: Req, send: (r: Req, p: Pending<Res>) => void): Promise<Res | null> {
    return new Promise((resolve) => {
      const pending: Pending<Res> = { id: nextId++, resolve };
      if (!lane.inFlight) {
        send(req, pending);
        return;
      }
      lane.queued?.pending.resolve(null);
      lane.queued = { req, pending };
    });
  }

  return {
    setSite: (site) => worker.postMessage({ kind: 'site', site }),
    evaluate: (input) => request(evalLane, input, sendEval),
    push: (result, designId, push) => request(pushLane, { result, designId, push }, sendPush),
    dispose: () => {
      for (const lane of [evalLane, pushLane] as Lane<unknown, unknown>[]) {
        lane.inFlight?.resolve(null);
        lane.queued?.pending.resolve(null);
        lane.inFlight = null;
        lane.queued = null;
      }
      worker.terminate();
    },
  };
}

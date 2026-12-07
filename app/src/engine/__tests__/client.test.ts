// The worker client: latest request wins, superseded requests resolve to null, one request in flight.

import { describe, expect, it } from 'vitest';
import { createEngineClient } from '../client';
import type { WorkerLike } from '../client';
import { evaluate } from '../evaluate';
import type { WorkerRequest, WorkerResponse } from '../protocol';
import { pushDesign } from '../push';
import { handleRequest } from '../worker-core';
import type { EngineSite } from '../../types';
import { SITE, workedExample } from './kit';

/** A fake worker that answers only when told to, using the real handler. */
function fakeWorker(): { worker: WorkerLike; sent: WorkerRequest[]; flush: () => void } {
  const sent: WorkerRequest[] = [];
  let site: EngineSite | null = null;
  const queue: WorkerRequest[] = [];
  const worker: WorkerLike = {
    onmessage: null,
    postMessage: (m) => {
      sent.push(m);
      queue.push(m);
    },
    terminate: () => undefined,
  };
  const flush = (): void => {
    while (queue.length) {
      const req = queue.shift() as WorkerRequest;
      const out = handleRequest(req, site, evaluate, pushDesign);
      site = out.site;
      const res: WorkerResponse | null = out.response;
      if (res) worker.onmessage?.({ data: res } as MessageEvent<WorkerResponse>);
    }
  };
  return { worker, sent, flush };
}

describe('engine client', () => {
  it('latest request wins: queued requests are coalesced, stale answers become null', async () => {
    const fw = fakeWorker();
    const client = createEngineClient(() => fw.worker);
    client.setSite(SITE);
    const first = client.evaluate(workedExample({ floorHeight: 3.0 }));
    const second = client.evaluate(workedExample({ floorHeight: 3.1 }));
    const third = client.evaluate(workedExample({ floorHeight: 3.2 }));
    // Only the first is in flight; the second was replaced by the third.
    expect(fw.sent.filter((m) => m.kind === 'evaluate').length).toBe(1);
    expect(await second).toBeNull();
    fw.flush();
    expect(await first).toBeNull();
    fw.flush();
    const r = await third;
    expect(r?.input.floorHeight).toBe(3.2);
    expect(fw.sent.filter((m) => m.kind === 'evaluate').length).toBe(2);
  });

  it('a lone request resolves with its result', async () => {
    const fw = fakeWorker();
    const client = createEngineClient(() => fw.worker);
    client.setSite(SITE);
    const p = client.evaluate(workedExample());
    fw.flush();
    const r = await p;
    expect(r?.status).toBe('ok');
    const q = client.push(r ?? evaluate(workedExample(), SITE), 'A', { floorsDelta: 1, plateScale: 1 });
    fw.flush();
    expect((await q)?.floorsCount).toBe((r?.designs[0].floorsCount ?? 0) + 1);
    client.dispose();
  });

  it('evaluating before the site is loaded answers with an error, not a stale result', async () => {
    const fw = fakeWorker();
    const client = createEngineClient(() => fw.worker);
    const p = client.evaluate(workedExample());
    fw.flush();
    expect(await p).toBeNull();
  });
});

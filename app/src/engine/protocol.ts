// Messages between the UI thread and the engine worker.

import type { EngineInput, EngineSite } from '../types';
import type { Design, DesignId, EngineResult, PushRequest } from './types';

export type WorkerRequest =
  | { kind: 'site'; site: EngineSite }
  | { kind: 'evaluate'; id: number; input: EngineInput }
  | { kind: 'push'; id: number; result: EngineResult; designId: DesignId; push: PushRequest };

export type WorkerResponse =
  | { kind: 'evaluate'; id: number; result: EngineResult; ms: number }
  | { kind: 'push'; id: number; design: Design | null; ms: number }
  | { kind: 'error'; id: number; message: string };

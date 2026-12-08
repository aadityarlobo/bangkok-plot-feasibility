// The assistant bar's state: what was last asked, what was done (with Undo), the answer, and frontage and
// depth waiting for a plot from the road. Sending builds the context from the stores, calls /api/assist,
// checks every action and applies the good ones.

import { create } from 'zustand';
import { edgesFor } from '../state/edgeCache';
import { useCaseStore } from '../state/store';
import { useResultsStore } from '../state/results';
import { applyAction, applySides, type Line, type PendingSides } from './apply';
import { buildContext } from './context';
import { checkAction, readReply } from './validate';

export const MAX_TEXT = 500;
const TIMEOUT_MS = 30_000;

const FAILED = 'The assistant could not answer. Everything else works as usual.';
const ERROR_TEXT: Record<string, string> = {
  not_configured: 'The assistant is not set up here. Everything else works as usual.',
  rate_limited: 'Too many requests from here for now. Try again later.',
  busy: 'The assistant is busy. Try again later.',
  overloaded: 'The assistant is busy. Try again shortly.',
  timeout: 'The assistant took too long. Try again.',
  too_long: `Keep it under ${MAX_TEXT} characters.`,
};

export interface AssistState {
  status: 'idle' | 'sending';
  asked: string | null;
  lines: Line[];
  reply: string | null;
  error: string | null;
  pending: PendingSides | null;
  /** The plot serial when the sides started waiting: only a newer plot takes them. */
  pendingSerial: number;
  send(text: string, extra: { siteNotes: readonly string[]; themeShown: 'light' | 'dark' }): Promise<void>;
  /** Called when the plot changes: applies waiting frontage and depth once a road plot is placed. */
  settlePending(): void;
  dismiss(): void;
}

let inflight: AbortController | null = null;

/** Turns the reply's actions into lines: applied, not done, or not understood. */
export function runActions(actions: readonly unknown[], refs: Parameters<typeof applyAction>[1]): { lines: Line[]; pending: PendingSides | null } {
  const lines: Line[] = [];
  let pending: PendingSides | null = null;
  for (const raw of actions) {
    const c = checkAction(raw);
    if (!c.ok) {
      lines.push({ text: `Not understood: ${c.why}`, kind: 'not' });
      continue;
    }
    const out = applyAction(c.action, refs);
    lines.push(...out.lines);
    if (out.pending) {
      const prev = pending as PendingSides | null;
      pending = { frontage: out.pending.frontage ?? prev?.frontage ?? null, depth: out.pending.depth ?? prev?.depth ?? null };
    }
  }
  return { lines, pending };
}

export const useAssistStore = create<AssistState>()((set, get) => ({
  status: 'idle',
  asked: null,
  lines: [],
  reply: null,
  error: null,
  pending: null,
  pendingSerial: 0,

  send: async (raw, extra) => {
    const text = raw.trim().slice(0, MAX_TEXT);
    if (!text) return;
    inflight?.abort();
    const ctrl = new AbortController();
    inflight = ctrl;
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    set({ status: 'sending', asked: text, error: null });

    const cs = useCaseStore.getState();
    const edges = cs.site && cs.inputs.plot.length >= 3 ? edgesFor(cs.inputs, cs.site) : [];
    const { context, refs } = buildContext({ cs, rs: useResultsStore.getState(), edges, siteNotes: extra.siteNotes, themeShown: extra.themeShown });

    let error: string | null = null;
    let reply: ReturnType<typeof readReply> = null;
    try {
      const resp = await fetch('/api/assist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, context }),
        signal: ctrl.signal,
      });
      const data: unknown = await resp.json().catch(() => null);
      if (!resp.ok) {
        const code = (data as { error?: { code?: unknown } } | null)?.error?.code;
        error = (typeof code === 'string' && ERROR_TEXT[code]) || FAILED;
      } else {
        reply = readReply(data);
        if (!reply) error = FAILED;
      }
    } catch {
      if (inflight !== ctrl) return; // replaced by a newer request
      error = ctrl.signal.aborted ? ERROR_TEXT.timeout : FAILED;
    } finally {
      clearTimeout(timer);
    }
    if (inflight !== ctrl) return;
    inflight = null;
    if (error || !reply) {
      set({ status: 'idle', error: error ?? FAILED, lines: [], reply: null });
      return;
    }
    const { lines, pending } = runActions(reply.actions, refs);
    set({
      status: 'idle',
      lines,
      reply: reply.reply || (lines.length ? null : 'Nothing to change. Try saying it another way.'),
      ...(pending ? { pending, pendingSerial: useCaseStore.getState().plotSerial } : {}),
    });
  },

  settlePending: () => {
    const p = get().pending;
    if (!p) return;
    const cs = useCaseStore.getState();
    if (cs.drawing) return;
    set({ pending: null });
    // Drawing ended: a new road plot gets the waiting sides; a cancelled drawing drops them.
    if (cs.plotSerial > get().pendingSerial && cs.shape?.kind === 'road' && cs.inputs.plot.length >= 3) set({ lines: [...get().lines.filter((l) => l.kind !== 'wait'), ...applySides(p)] });
    else set({ lines: get().lines.filter((l) => l.kind !== 'wait') });
  },

  dismiss: () => set({ asked: null, lines: [], reply: null, error: null }),
}));

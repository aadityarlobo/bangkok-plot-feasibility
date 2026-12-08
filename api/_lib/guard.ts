// The gate in front of every paid endpoint: POST only, JSON only, same origin, a body size cap, an
// hourly limit for each address and one hourly cap for the whole instance. Counts are held in memory,
// so they reset when the instance restarts; that is enough to stop a stray loop or a casual abuser.

import { header, sendError, type ApiRequest, type ApiResponse } from './http';

export interface GuardOptions {
  /** The endpoint's name: each endpoint keeps its own count for each address. */
  name: string;
  perHour: number;
  maxBodyBytes: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_GLOBAL_PER_HOUR = 300;
/** Above this many addresses the old windows are swept, so the map cannot grow without end. */
const SWEEP_AT = 5000;

interface Window {
  start: number;
  count: number;
}

const perAddress = new Map<string, Window>();
let global: Window = { start: 0, count: 0 };

/** Forgets every count (tests only). */
export function resetGuard(): void {
  perAddress.clear();
  global = { start: 0, count: 0 };
}

function globalLimit(): number {
  const n = Number(process.env.PLOT_AI_GLOBAL_PER_HOUR);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_GLOBAL_PER_HOUR;
}

export function clientIp(req: ApiRequest): string {
  const fwd = header(req, 'x-forwarded-for');
  const first = fwd?.split(',')[0]?.trim();
  return first || header(req, 'x-real-ip')?.trim() || req.socket?.remoteAddress || 'unknown';
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True when the Origin (or, without one, the Referer) names this host or the local machine. */
export function sameOrigin(req: ApiRequest): boolean {
  const from = hostOf(header(req, 'origin')) ?? hostOf(header(req, 'referer'));
  if (!from) return false;
  const name = from.replace(/:\d+$/, '');
  if (LOCAL.has(name)) return true;
  const hosts = [header(req, 'x-forwarded-host'), header(req, 'host')]
    .filter((h): h is string => !!h)
    .map((h) => h.split(',')[0].trim().toLowerCase());
  return hosts.includes(from);
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** The body as a value: Vercel gives it parsed, a raw string or Buffer is parsed here. */
function readBody(req: ApiRequest): { ok: true; body: unknown; bytes: number } | { ok: false } {
  let raw: unknown;
  try {
    // Vercel parses the body when it is first read and throws on broken JSON.
    raw = req.body;
  } catch {
    return { ok: false };
  }
  if (raw === undefined || raw === null || raw === '') return { ok: false };
  if (typeof raw === 'string' || raw instanceof Uint8Array) {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    try {
      return { ok: true, body: JSON.parse(text), bytes: byteLength(text) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, body: raw, bytes: byteLength(JSON.stringify(raw)) };
}

function take(w: Window, now: number): Window {
  return now - w.start >= HOUR_MS ? { start: now, count: 0 } : w;
}

function sweep(now: number): void {
  if (perAddress.size < SWEEP_AT) return;
  for (const [k, w] of perAddress) if (now - w.start >= HOUR_MS) perAddress.delete(k);
}

/**
 * Checks the request. On refusal it sends the JSON error itself and returns null; otherwise it counts
 * the request against both limits and returns the parsed body and the caller's address.
 */
export async function guard(req: ApiRequest, res: ApiResponse, opts: GuardOptions): Promise<{ body: unknown; ip: string } | null> {
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendError(res, 405, 'method_not_allowed', 'Use POST.');
    return null;
  }
  const type = (header(req, 'content-type') ?? '').toLowerCase();
  if (!type.startsWith('application/json')) {
    sendError(res, 415, 'unsupported_media_type', 'Send JSON.');
    return null;
  }
  if (!sameOrigin(req)) {
    sendError(res, 403, 'forbidden_origin', 'Requests must come from this site.');
    return null;
  }
  const declared = Number(header(req, 'content-length'));
  if (Number.isFinite(declared) && declared > opts.maxBodyBytes) {
    sendError(res, 413, 'too_large', 'The request is too large.');
    return null;
  }
  const read = readBody(req);
  if (!read.ok) {
    sendError(res, 400, 'bad_json', 'The request body is not valid JSON.');
    return null;
  }
  if (read.bytes > opts.maxBodyBytes) {
    sendError(res, 413, 'too_large', 'The request is too large.');
    return null;
  }

  const now = Date.now();
  const ip = clientIp(req);
  const key = `${opts.name}\u0000${ip}`;
  const mine = take(perAddress.get(key) ?? { start: now, count: 0 }, now);
  if (mine.count >= opts.perHour) {
    res.setHeader('Retry-After', Math.max(1, Math.ceil((mine.start + HOUR_MS - now) / 1000)));
    sendError(res, 429, 'rate_limited', 'Too many requests from this address. Try again later.');
    return null;
  }
  global = take(global, now);
  if (global.count >= globalLimit()) {
    res.setHeader('Retry-After', Math.max(1, Math.ceil((global.start + HOUR_MS - now) / 1000)));
    sendError(res, 429, 'busy', 'The service is busy. Try again later.');
    return null;
  }
  sweep(now);
  perAddress.set(key, { start: mine.start, count: mine.count + 1 });
  global = { start: global.start, count: global.count + 1 };
  return { body: read.body, ip };
}

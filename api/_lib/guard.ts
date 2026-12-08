// The gate in front of every paid endpoint: POST only, JSON only, same origin, a body size cap, a nesting
// cap, an hourly limit for each address and an hourly cap for each endpoint on this instance. Counts are
// held in memory, so they reset when the instance restarts and each instance keeps its own: this stops a
// stray loop or a casual abuser, not a determined one. The hard ceiling on spending is the spend limit set
// on the Anthropic workspace that owns the key (research/security-review.md).

import { header, sendError, type ApiRequest, type ApiResponse } from './http';

export interface GuardOptions {
  /** The endpoint's name: each endpoint keeps its own count for each address and its own instance cap. */
  name: string;
  perHour: number;
  maxBodyBytes: number;
  /** This endpoint's cap for the whole instance per hour; PLOT_AI_GLOBAL_PER_HOUR, when set, overrides it. */
  globalPerHour?: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_GLOBAL_PER_HOUR = 300;
/** Above this many addresses the old windows are swept, so the map cannot grow without end. */
const SWEEP_AT = 5000;
/** JSON deeper than this is refused: real bodies are 3 levels deep, and deep nesting can overflow the stack. */
export const MAX_DEPTH = 32;

interface Window {
  start: number;
  count: number;
}

const perAddress = new Map<string, Window>();
const perEndpoint = new Map<string, Window>();

/** Forgets every count (tests only). */
export function resetGuard(): void {
  perAddress.clear();
  perEndpoint.clear();
}

function globalLimit(opts: GuardOptions): number {
  const n = Number(process.env.PLOT_AI_GLOBAL_PER_HOUR);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return opts.globalPerHour ?? DEFAULT_GLOBAL_PER_HOUR;
}

/** True on Vercel, whose edge overwrites X-Forwarded-For so a client cannot forge it. */
const behindVercel = () => process.env.VERCEL === '1';

/**
 * The caller's address, as the key for the hourly count. Forwarding headers are believed only on Vercel,
 * which overwrites X-Forwarded-For "to prevent IP spoofing" (vercel.com/docs/headers/request-headers);
 * anywhere else (the dev server, another host) a client could write them, so the socket's address is used.
 * An IPv6 address counts by its /64, the block one subscriber gets, so rotating addresses inside it does
 * not buy more requests.
 */
export function clientIp(req: ApiRequest): string {
  let ip: string | undefined;
  if (behindVercel()) ip = header(req, 'x-forwarded-for')?.split(',')[0]?.trim() || header(req, 'x-real-ip')?.trim();
  return addressKey(ip || req.socket?.remoteAddress || 'unknown');
}

/** An IPv4 address as is (an IPv4-mapped IPv6 one as IPv4); an IPv6 address cut to its /64. */
export function addressKey(ip: string): string {
  const a = ip
    .trim()
    .toLowerCase()
    .replace(/^\[([^\]]*)\](:\d+)?$/, '$1')
    .replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (mapped) return mapped[1];
  if (!a.includes(':')) return a;
  const [head, tail = ''] = a.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = a.includes('::') ? [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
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
const isLocal = (host: string) => LOCAL.has(host.replace(/:\d+$/, ''));

/**
 * True when the Origin (or, without one, the Referer) names the host this request was sent to, and the
 * browser's own Sec-Fetch-Site (which a page cannot set) does not say otherwise. The local machine counts
 * as one site only when the request was sent to the local machine. This keeps other websites from
 * spending the key through their visitors' browsers; it is not a password, as any script can write an
 * Origin header.
 */
export function sameOrigin(req: ApiRequest): boolean {
  const site = header(req, 'sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const from = hostOf(header(req, 'origin')) ?? hostOf(header(req, 'referer'));
  if (!from) return false;
  // X-Forwarded-Host is believed only on Vercel, which sets it; elsewhere a client could write it.
  const hosts = [behindVercel() ? header(req, 'x-forwarded-host') : undefined, header(req, 'host')]
    .filter((h): h is string => !!h)
    .map((h) => h.split(',')[0].trim().toLowerCase());
  if (hosts.includes(from)) return true;
  return isLocal(from) && hosts.length > 0 && hosts.every(isLocal);
}

/** True when a parsed value nests no deeper than `max`; walked without recursion. */
export function shallow(v: unknown, max = MAX_DEPTH): boolean {
  const stack: [unknown, number][] = [[v, 1]];
  while (stack.length) {
    const [x, d] = stack.pop() as [unknown, number];
    if (!x || typeof x !== 'object') continue;
    if (d > max) return false;
    for (const c of Object.values(x)) if (c && typeof c === 'object') stack.push([c, d + 1]);
  }
  return true;
}

/** True when a raw JSON text nests no deeper than `max`; checked before parsing. */
export function shallowText(text: string, max = MAX_DEPTH): boolean {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (c === 92) i++; // a backslash: skip the escaped character
      else if (c === 34) inString = false;
    } else if (c === 34) inString = true;
    else if (c === 123 || c === 91) {
      if (++depth > max) return false;
    } else if (c === 125 || c === 93) depth--;
  }
  return true;
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

type Read = { ok: true; body: unknown; bytes: number } | { ok: false; code: 'bad_json' | 'too_deep' };

/** The body as a value: Vercel gives it parsed, a raw string or Buffer is parsed here. */
function readBody(req: ApiRequest): Read {
  let raw: unknown;
  try {
    // Vercel parses the body when it is first read and throws on broken JSON.
    raw = req.body;
  } catch {
    return { ok: false, code: 'bad_json' };
  }
  if (raw === undefined || raw === null || raw === '') return { ok: false, code: 'bad_json' };
  if (typeof raw === 'string' || raw instanceof Uint8Array) {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    if (!shallowText(text)) return { ok: false, code: 'too_deep' };
    try {
      return { ok: true, body: JSON.parse(text), bytes: byteLength(text) };
    } catch {
      return { ok: false, code: 'bad_json' };
    }
  }
  if (!shallow(raw)) return { ok: false, code: 'too_deep' };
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
  const type = (header(req, 'content-type') ?? '').toLowerCase().split(';')[0].trim();
  if (type !== 'application/json') {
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
    if (read.code === 'too_deep') sendError(res, 400, 'bad_request', 'The request is nested too deeply.');
    else sendError(res, 400, 'bad_json', 'The request body is not valid JSON.');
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
  const all = take(perEndpoint.get(opts.name) ?? { start: now, count: 0 }, now);
  if (all.count >= globalLimit(opts)) {
    res.setHeader('Retry-After', Math.max(1, Math.ceil((all.start + HOUR_MS - now) / 1000)));
    sendError(res, 429, 'busy', 'The service is busy. Try again later.');
    return null;
  }
  sweep(now);
  perAddress.set(key, { start: mine.start, count: mine.count + 1 });
  perEndpoint.set(opts.name, { start: all.start, count: all.count + 1 });
  return { body: read.body, ip };
}

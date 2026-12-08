// During `npm run dev`, serves each handler in ../api/<name>.ts at /api/<name>, as Vercel does once
// deployed. The server-only settings in app/.env.local (the Anthropic key and the PLOT_ limits) go into
// this Node process for the handlers; nothing here reaches the client bundle, which only ever sees
// VITE_ variables.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(here, '../api');
/** The dev server stops reading a body past this; each handler's guard sets its own smaller cap. */
const HARD_CAP_BYTES = 4.5 * 1024 * 1024;
const BODY_TIMEOUT_MS = 20_000;

const SERVER_ONLY = (key: string) => key === 'ANTHROPIC_API_KEY' || key.startsWith('PLOT_');

function readRaw(req: IncomingMessage): Promise<string | 'too_large' | 'timeout'> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    // A body that never ends is dropped after a while instead of holding the connection open.
    const timer = setTimeout(() => {
      resolve('timeout');
      req.destroy();
    }, BODY_TIMEOUT_MS);
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > HARD_CAP_BYTES) {
        clearTimeout(timer);
        resolve('too_large');
        req.destroy();
        return;
      }
      parts.push(c);
    });
    req.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(parts).toString('utf8'));
    });
    req.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

function fail(res: ServerResponse, status: number, code: string, message: string) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: { code, message } }));
}

export function devApi(): Plugin {
  return {
    name: 'plot-dev-api',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, here, '');
      for (const [k, v] of Object.entries(env)) if (SERVER_ONLY(k) && process.env[k] === undefined) process.env[k] = v;

      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const m = /^\/api\/([a-z0-9-]+)\/?$/.exec(url.pathname);
        if (!m) return next();
        const file = path.join(API_DIR, `${m[1]}.ts`);
        if (!existsSync(file)) return fail(res, 404, 'not_found', 'No such endpoint.');
        try {
          const mod = (await server.ssrLoadModule(file)) as { default?: (q: unknown, s: unknown) => Promise<void> };
          if (typeof mod.default !== 'function') return fail(res, 500, 'internal', 'The endpoint has no handler.');
          const raw = await readRaw(req);
          if (raw === 'too_large') return fail(res, 413, 'too_large', 'The request is too large.');
          if (raw === 'timeout') return fail(res, 408, 'timeout', 'The request took too long to arrive.');
          (req as IncomingMessage & { body?: unknown }).body = raw;
          await mod.default(req, res);
        } catch {
          if (!res.headersSent) fail(res, 500, 'internal', 'Something went wrong.');
        }
      });
    },
  };
}

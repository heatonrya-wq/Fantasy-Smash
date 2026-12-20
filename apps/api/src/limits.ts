// Limits on how much one visitor can ask of the API. Counts are kept in memory, which is enough for one server.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIPv6 } from 'node:net';
import type { FastifyRequest } from 'fastify';
import { HttpError } from './db.js';

const WINDOW_MS = 60_000;
/** Requests a minute. A page makes about ten. The match PC sends live stats several times a second. */
export const PER_MINUTE = { all: 600, changes: 120, joins: 10, runner: 6000 };

/** The website proves itself with a key made from the Clerk secret both services already have. Must match apps/web/lib/api.ts. */
export const webKey = (secret: string) => createHmac('sha256', secret).update('fantasy-smash web to api').digest('hex');

const header = (req: FastifyRequest, name: string) => { const v = req.headers[name]; return typeof v === 'string' && v ? v : null; };
/** One home usually has a whole /64 of IPv6 addresses, so those count as one visitor. */
const sameHome = (address: string) => {
  if (!isIPv6(address) || address.startsWith('::')) return address;
  const [left = '', right] = address.split('::'), head = left.split(':'), tail = right ? right.split(':') : [];
  const groups = right === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
};

export function limits(key?: string) {
  let started = Date.now();
  const counts = new Map<string, number>();
  const count = (name: string, most: number) => {
    const now = Date.now();
    if (now - started >= WINDOW_MS) { counts.clear(); started = now; }
    const n = (counts.get(name) ?? 0) + 1;
    counts.set(name, n);
    if (n > most) throw new HttpError(429, 'too_many_requests', 'too many requests; wait a minute');
  };
  const fromWebsite = (req: FastifyRequest) => {
    const given = Buffer.from(header(req, 'x-web-key') ?? ''), wanted = Buffer.from(key ?? '');
    return wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
  };
  /** Who is asking, or null for a program on this same computer. */
  const visitor = (req: FastifyRequest): string | null => {
    const named = (fromWebsite(req) && header(req, 'x-visitor')) || header(req, 'cf-connecting-ip') || header(req, 'x-forwarded-for')?.split(',')[0]?.trim();
    if (named) return sameHome(named);
    return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip) ? null : sameHome(req.ip);
  };
  return {
    visitor,
    check(req: FastifyRequest) {
      const who = visitor(req), path = req.url.split('?')[0]!;
      if (who === null || path === '/health') return;
      if (path.startsWith('/runner/')) return count(`runner ${who}`, PER_MINUTE.runner);
      count(`all ${who}`, PER_MINUTE.all);
      if (req.method !== 'GET' && req.method !== 'HEAD') count(`changes ${who}`, PER_MINUTE.changes);
      if (req.method === 'POST' && /^\/v1\/leagues\/(join-by-code|[^/]+\/join)\/?$/.test(path)) count(`joins ${who}`, PER_MINUTE.joins); // invite codes can't be guessed
    },
  };
}

// The one place that calls the Claude API. Everything here may fail: the caller then uses a written line.
// The key comes only from ANTHROPIC_API_KEY, is never logged, and no other sign-in on this machine is picked up.

import Anthropic from '@anthropic-ai/sdk';
import { one, type Db } from '../db.js';

/** Dollars for a million tokens: in, written to the cache for an hour, read from it, out. From platform.claude.com, December 23, 2026. */
const PRICES: Record<string, [number, number, number, number]> = {
  'claude-opus-5-6': [4, 8, 0.2, 20], 'claude-sonnet-5-6': [2, 4, 0.1, 10], 'claude-haiku-5-5': [0.1, 0.2, 0.01, 0.5],
};
/** What another model costs at most, for one the API chose itself after a refusal. */
const DEAREST: [number, number, number, number] = [5, 10, 0.5, 25];
export const MODELS: Array<[string, string]> = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5']];
export const MOST_OUT = 1500, WAIT_MS = 9000;

export interface Usage { in: number; cached: number; written: number; out: number }
export const dollars = (model: string, u: Usage) => {
  const [i, w, r, o] = PRICES[model] ?? DEAREST;
  return (u.in * i + u.written * w + u.cached * r + u.out * o) / 1e6;
};
/** More than a call can cost: every three letters a token, nothing cached yet, and the longest answer. */
export const atMost = (model: string, letters: number) => dollars(model, { in: 0, cached: 0, written: Math.ceil(letters / 3), out: MOST_OUT });

export interface Asked { model: string; system: string; user: string; schema: Record<string, unknown> }
export type Answer = { ok: true; value: any; model: string; usage: Usage } | { ok: false; why: 'no_key' | 'refused' | 'cut_off' | 'bad_answer' | 'timeout' | 'bad_key' | 'busy' | 'error'; /** Null when it isn't known what it cost. */ usage: Usage | null; model?: string };
export type Caller = (a: Asked) => Promise<Answer>;

const NOTHING: Usage = { in: 0, cached: 0, written: 0, out: 0 };
export function claudeCaller(apiKey = process.env.ANTHROPIC_API_KEY, baseURL?: string): Caller | null {
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, authToken: null, ...(baseURL ? { baseURL } : {}), timeout: WAIT_MS, maxRetries: 0 });
  return async ({ model, system, user, schema }) => {
    const haiku = model.startsWith('claude-haiku');
    try {
      const m = await client.beta.messages.create({
        model, max_tokens: MOST_OUT, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral', ttl: '1h' } }], messages: [{ role: 'user', content: user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema } }, ...(haiku ? {} : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
      });
      const usage: Usage = { in: m.usage.input_tokens, cached: m.usage.cache_read_input_tokens ?? 0, written: m.usage.cache_creation_input_tokens ?? 0, out: m.usage.output_tokens }, about = { usage, model: m.model };
      if (m.stop_reason === 'refusal') return { ok: false, why: 'refused', ...about };
      if (m.stop_reason === 'max_tokens') return { ok: false, why: 'cut_off', ...about };
      if (m.stop_reason !== 'end_turn') return { ok: false, why: 'bad_answer', ...about };
      try { return { ok: true, value: JSON.parse(m.content.map(b => (b.type === 'text' ? b.text : '')).join('')), ...about }; } catch { return { ok: false, why: 'bad_answer', ...about }; }
    } catch (e) {
      // A request the API turned down costs nothing. One that broke off may have been written and billed.
      if (e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, why: 'timeout', usage: null };
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, why: 'bad_key', usage: NOTHING };
      if (e instanceof Anthropic.RateLimitError) return { ok: false, why: 'busy', usage: NOTHING };
      if (e instanceof Anthropic.APIError && e.status && e.status < 500) return { ok: false, why: 'error', usage: NOTHING };
      return { ok: false, why: 'error', usage: null };
    }
  };
}

/** What Claude has cost, for admins. */
export const spending = async (db: Db, leagueId: string) => one(db, `select coalesce(sum(dollars) filter (where league_id = $1 and place = 'draft'), 0)::float draft, coalesce(sum(dollars) filter (where at >= date_trunc('month', clock_timestamp())), 0)::float as month,
  count(*) filter (where league_id = $1)::int calls, count(*) filter (where league_id = $1 and outcome not in ('said','silent','open'))::int failed from ai_calls`, [leagueId]);

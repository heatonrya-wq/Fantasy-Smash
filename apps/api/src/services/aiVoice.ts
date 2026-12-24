// One AI owner says one thing, in its own words (docs/ai-owners.md, step M.13). Any part of the game can use speak().
// A call is about one character and holds only what that owner may see: contextFor() starts empty and is the only place that adds anything.
// Claude writes words and nothing else. When it can't, a written line takes over; when its line is bad twice, the character stays silent.

import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { many, one, tx, type Db } from '../db.js';
import { characterOf } from '../domain/aiCharacters.js';
import { hasLink, neverSaid, pickLine, type Occasion, type Slots } from '../domain/aiLines.js';
import { ANSWER, voiceOf } from '../domain/aiVoices.js';
import { rng } from '../domain/odds.js';
import { againSoSoon, likeBefore, soundsWritten } from '../domain/plainTalk.js';
import { regardFor, type Tone } from '../domain/regard.js';
import { chatFor, maySpeak, speaker, type Place } from './aiTalk.js';
import { atMost, dollars, type Caller } from './claudeCall.js';
import { draftView } from './managerView.js';
import { setting } from './settings.js';

export interface Moment {
  ownerId: string; place: Extract<Place, 'draft'>; occasion: Occasion;
  /** In plain words, from public facts. */ happened: string;
  /** This character's own reason, when it was its own pick. */ why?: string | null;
  slots: Slots; pick?: number | null;
  /** The message it answers. */ message?: { id: string; by: string; byId: string; text: string } | null;
  /** Checked again when the words are there: false when the moment has passed. */ still?: () => Promise<boolean>;
}
export interface Spoken { text: string; mood: string; tone: Tone | null; line: string | null }

/** Where this AI owner stands with each person, from what they said to it. */
async function peopleFor(db: Db, a: any, pick: number | null, now: Date) {
  const rows = await many(db, `select r.by_id, t.name, r.tone, r.pick, r.at, m.body from ai_remarks r join league_messages m on m.id = r.message_id join fantasy_teams t on t.id = r.by_id where r.fantasy_team_id = $1 and r.at <= $2 order by m.created_at, m.id`, [a.id, now]);
  return [...new Set(rows.map(r => r.by_id))].map(id => {
    const mine = rows.filter(r => r.by_id === id);
    const stand = regardFor(a.character, mine.map(r => ({ tone: r.tone, ago: pick && r.pick ? Math.max(0, pick - r.pick) : Math.max(0, 12 * (+now - +r.at) / 86_400_000) })));
    return { id: id as string, name: mine[0].name as string, stand, saidToYou: mine.filter(r => r.tone !== 'plain').slice(-4).map(r => ({ tone: r.tone, text: r.body.slice(0, 200) })) };
  });
}

/** Everything a character may know for one line. It starts empty; each part is what this owner's own API would show it, or public. */
export async function contextFor(db: Db, m: Moment, now: Date) {
  const a = await speaker(db, m.ownerId), out: Record<string, unknown> = {};
  out.you = a.name;
  out.happened = m.happened;
  if (m.message) out.answering = { by: m.message.by, wrote: m.message.text.slice(0, 500) };
  if (m.why) out.yourOwnReason = m.why;
  const v = await draftView(db, m.ownerId, now), people = await peopleFor(db, a, v.pick, now);
  const names = new Map((await many(db, `select f.id, coalesce(f.nickname, c.name) name, f.level from fighters f join characters c on c.id = f.character_id where f.season_id = $1`, [a.season])).map(f => [f.id as string, { fighter: f.name, level: f.level }]));
  const last = v.picks.filter((p: any) => p.fighter), teams = new Map<string, string[]>();
  for (const p of last) teams.set(p.name, [...teams.get(p.name) ?? [], `${names.get(p.fighter)!.fighter} (level ${names.get(p.fighter)!.level})`]);
  out.draft = { pick: v.pick, of: v.picks.length, lastPicks: last.slice(-8).map((p: any) => ({ pick: p.pick, owner: p.name, ...names.get(p.fighter) })), teams: Object.fromEntries(teams), bestLeft: [...v.free as any[]].sort((x, y) => y.level - x.level).slice(0, 10).map(f => `${f.name} (level ${f.level})`) };
  out.yourTeam = teams.get(a.name) ?? [];
  out.people = people.map(({ id: _, ...p }) => p);
  out.chat = (await chatFor(db, a.league)).slice(-20).map(c => ({ by: c.by, wrote: String(c.said).slice(0, 300) }));
  out.yourLastLines = await lastLines(db, a.id);
  return { a, out, people };
}
const lastLines = async (db: Db, ownerId: string): Promise<string[]> => (await many(db, `select body from ai_lines where fantasy_team_id = $1 and place in ('draft','chat') and hidden_at is null order by said_at desc, id limit 6`, [ownerId])).map(l => l.body).reverse();

/** Why a line from Claude can't be used, in words that help it write another, or null. */
export function voiceProblem(text: unknown, character: string, given: string, system: string, before: string[]): string | null {
  if (typeof text !== 'string' || !text.trim() || /[\p{Cc}\p{Cf}<>{}]/u.test(text)) return 'it is not plain text';
  if ([...text].length > 240) return 'it is too long';
  if (hasLink(text)) return 'it has a link or an address in it';
  if (neverSaid(text)) return 'it says something you never say';
  const facts = new Set(given.match(/\d+/g) ?? []), wrong = (text.match(/\d+/g) ?? []).find(n => !facts.has(n));
  if (wrong) return `the number ${wrong} is not in what you were given`;
  const words = (s: string) => s.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [], mine = words(text), told = ` ${words(system).join(' ')} `;
  for (let i = 0; i + 7 <= mine.length; i++) if (told.includes(` ${mine.slice(i, i + 7).join(' ')} `)) return 'it copies your instructions or their examples';
  const written = soundsWritten(text);
  if (written) return `it sounds written instead of said (${written})`;
  if (likeBefore(text, before.slice(-4))) return 'it is too much like one of your last lines';
  return againSoSoon(character, text, before) ? 'your catchphrase was in your last line already' : null;
}

// Money ----------------------------------------------------------------------------------

/** Puts the most a call can cost aside, or gives back null when that would go over a limit. */
async function reserve(pool: pg.Pool, a: any, m: Moment, model: string, letters: number, given: unknown): Promise<string | null> {
  const most = atMost(model, letters);
  return tx(pool, async c => {
    await c.query(`select pg_advisory_xact_lock(hashtext('ai-spend'))`);
    const s = await one(c, `select coalesce(sum(dollars) filter (where league_id = $1 and place = $2), 0)::float here, coalesce(sum(dollars) filter (where at >= date_trunc('month', clock_timestamp())), 0)::float month from ai_calls`, [a.league, m.place]);
    if (s.here + most > setting(a.config, 'aiVoice.draftDollars') || s.month + most > setting(a.config, 'aiVoice.monthDollars')) return null;
    await c.query(`update ai_calls set given = null where given is not null and at < clock_timestamp() - interval '14 days'`);
    return (await one(c, 'insert into ai_calls (league_id, fantasy_team_id, place, occasion, model, dollars, given) values ($1,$2,$3,$4,$5,$6,$7) returning id', [a.league, a.id, m.place, m.occasion, model, most, JSON.stringify(given)])).id;
  });
}
/** What Claude has cost, for admins. */
export const spending = async (db: Db, leagueId: string) => one(db, `select coalesce(sum(dollars) filter (where league_id = $1 and place = 'draft'), 0)::float draft, coalesce(sum(dollars) filter (where at >= date_trunc('month', clock_timestamp())), 0)::float month,
  count(*) filter (where league_id = $1)::int calls, count(*) filter (where league_id = $1 and outcome not in ('said','silent','open'))::int failed from ai_calls`, [leagueId]);

// Speaking ---------------------------------------------------------------------------------

/** After a refused key, or three failures in a row, nobody calls for a while. */
const rest = { until: 0, failed: 0 };
export const wakeUp = () => { rest.until = 0; rest.failed = 0; };

/** What Claude says, 'silent' when the character has nothing to say, or null when a written line should take over. */
async function ask(pool: pg.Pool, m: Moment, call: Caller, now: Date): Promise<Spoken | 'silent' | null> {
  const { a, out } = await contextFor(pool, m, now), model = setting(a.config, 'aiVoice.model') as string, system = voiceOf(a.character), before = out.yourLastLines as string[];
  let user = JSON.stringify(out);
  for (let go = 0; go < 2; go++) {
    if (Date.now() < rest.until) return null;
    const id = await reserve(pool, a, m, model, system.length + user.length, out);
    if (!id) return go ? 'silent' : null;
    const r = await call({ model, system, user, schema: ANSWER }), serious = r.ok && r.value?.serious === true, silent = r.ok && r.value?.say === null;
    const wrong = !r.ok || silent ? null : serious ? (typeof r.value.say !== 'string' || r.value.say.length > 400 || neverSaid(r.value.say) ? 'it can’t be sent' : null) : voiceProblem(r.value?.say, a.character, user, system, before);
    await pool.query('update ai_calls set outcome = $2, dollars = coalesce($3, dollars), tokens_in = $4, tokens_cached = $5, tokens_written = $6, tokens_out = $7, model = $8 where id = $1',
      [id, !r.ok ? r.why : silent ? 'silent' : wrong ? 'bad_line' : 'said', r.usage && dollars(r.model ?? model, r.usage), r.usage?.in, r.usage?.cached, r.usage?.written, r.usage?.out, r.model ?? model]);
    if (!r.ok) {
      if (r.why === 'bad_key' || ++rest.failed >= 3) { rest.until = Date.now() + (r.why === 'bad_key' ? 10 : 2) * 60_000; rest.failed = 0; console.error(`AI voices rest: ${r.why}`); }
      return null;
    }
    rest.failed = 0;
    const tone = ['rude', 'nice', 'sorry', 'plain'].includes(r.value.tone) && m.message ? r.value.tone as Tone : null;
    if (tone) await pool.query('update ai_remarks set tone = $3 where message_id = $1 and fantasy_team_id = $2', [m.message!.id, a.id, tone]);
    if (silent) return 'silent';
    if (!wrong) return { text: r.value.say.trim(), mood: ['calm', 'pleased', 'annoyed', 'gloating'].includes(r.value.mood) ? r.value.mood : 'calm', tone, line: null };
    user = JSON.stringify({ ...out, yourDraft: r.value?.say, writeAnotherBecause: wrong });
  }
  return 'silent';
}

const MOOD: Partial<Record<Occasion, string>> = { drafted: 'pleased', gotFavourite: 'gloating', takenFromMe: 'annoyed', insulted: 'annoyed', thanked: 'pleased' };
/** One AI owner says something, or doesn't. Never throws: nobody waits for a line. */
export async function speak(pool: pg.Pool, m: Moment, call: Caller | null, now: Date): Promise<Spoken | null> {
  try {
    const a = await speaker(pool, m.ownerId);
    if (!a || !maySpeak(a, m.place) || !characterOf(a.character)) return null;
    let said = call && setting(a.config, 'aiVoice.on') === true ? await ask(pool, m, call, now) : null;
    if (said === 'silent') return null;
    if (!said) {
      const used = (await many(pool, 'select line from ai_lines where league_id = $1 and fantasy_team_id = $2 and line is not null order by said_at, id', [a.league, a.id])).map(l => l.line), l = pickLine(a.character, m.occasion, m.slots, used, rng(randomInt(2 ** 31)));
      if (!l) return null;
      said = { text: l.text, mood: MOOD[m.occasion] ?? 'calm', tone: null, line: l.id };
    }
    if (m.still && !await m.still()) return null;
    const { text, mood, line } = said;
    return await tx(pool, async c => {
      // It may have been silenced while the words were on their way.
      const b = await speaker(c, m.ownerId);
      if (!b || !maySpeak(b, m.place)) return null;
      const { id } = await one(c, `insert into ai_lines (league_id, fantasy_team_id, place, occasion, line, body, said_at, mood, pick) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, [b.league, b.id, m.place, m.occasion, line, text, now, mood, m.pick ?? null]);
      await c.query(`insert into league_messages (league_id, user_id, kind, body, created_at, ai_line_id) values ($1,$2,'chat',$3,clock_timestamp(),$4)`, [b.league, b.userId, text, id]);
      return said as Spoken;
    });
  } catch (e: any) {
    console.error(`AI voice, ${m.occasion}: ${e?.message}`);
    return null;
  }
}

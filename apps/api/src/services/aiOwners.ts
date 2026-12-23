// AI owners of a manager season: who plays which character, what each remembers, and what it thinks of the others (docs/ai-owners.md, step M.10).
// A memory holds only what that owner saw: its own offers, trades, claims and matches, and everyone's finished trades.

import { randomInt } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { after, CHARACTERS, faded, MOST_UNEVEN, NEUTRAL, tooUneven, type Character, type Deed, type Feeling } from '../domain/aiCharacters.js';
import { WORTH, type Mind } from '../domain/computerOwner.js';
import { rng } from '../domain/odds.js';
import { record, type Change, type Editor } from './admin.js';
import { spiritLevels } from './spirits.js';
import { chatFor } from './aiTalk.js';
import { makeKey } from './managerKeys.js';

export const characterOf = (slug: string | null | undefined): Character | undefined => CHARACTERS.find(c => c.slug === slug);

/** Gives computers that have none a character nobody else in the league plays, while there are any. Returns the names to use. */
export async function castCharacters(db: Db, leagueId: string, rand: () => number = rng(randomInt(2 ** 31))) {
  const taken = new Set((await many(db, 'select character from ai_owners where league_id = $1', [leagueId])).map(r => r.character));
  const free = CHARACTERS.filter(c => !taken.has(c.slug)).map(c => ({ c, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.c);
  for (const t of await many(db, 'select t.id, t.user_id from fantasy_teams t where t.league_id = $1 and t.computer and not exists (select 1 from ai_owners a where a.fantasy_team_id = t.id) order by t.seat', [leagueId])) {
    const c = free.shift();
    if (!c) return;
    await play(db, leagueId, t, c);
  }
}
async function play(db: Db, leagueId: string, t: { id: string; user_id: string }, c: Character, kind = 'computer') {
  await db.query(`insert into ai_owners (fantasy_team_id, league_id, kind, character) values ($1,$2,$3,$4) on conflict (fantasy_team_id) do update set kind = excluded.kind, character = excluded.character`, [t.id, leagueId, kind, c.slug]);
  await db.query('update fantasy_teams set name = $2 where id = $1', [t.id, c.name]);
  await db.query(`update users set display_name = $2 where id = $1 and auth_subject like 'cpu:%'`, [t.user_id, c.name]);
}

/** An admin says who runs a computer's seat: the server or a Claude session. The character can change until the draft is over. */
export async function setAi(db: Db, by: Editor, ownerId: string, input: any): Promise<Change> {
  const t = await maybe(db, `select t.id, t.user_id, t.league_id, l.status, l.season_id, a.kind, a.character, a.silenced from fantasy_teams t join leagues l on l.id = t.league_id join ai_owners a on a.fantasy_team_id = t.id where t.id::text = $1 for update of t`, [ownerId]);
  if (!t) throw new HttpError(404, 'not_found');
  const kind = input?.kind ?? t.kind, c = characterOf(input?.character ?? t.character);
  if (!['computer', 'claude'].includes(kind)) throw new HttpError(400, 'bad_kind');
  if (!c) throw new HttpError(400, 'bad_character');
  if (input?.silenced !== undefined) {
    if (typeof input.silenced !== 'boolean') throw new HttpError(400, 'bad_kind');
    await db.query('update ai_owners set silenced = $2 where fantasy_team_id = $1', [t.id, input.silenced]);
    if (input.kind === undefined && input.character === undefined) return record(db, by, t.season_id, 'league.ai_silence', 'fantasy_teams', t.id, { silenced: t.silenced }, { silenced: input.silenced, name: c.name });
  }
  if (c.slug !== t.character && !['forming', 'drafting'].includes(t.status)) throw new HttpError(409, 'season_started');
  if (await maybe(db, 'select 1 from ai_owners where league_id = $1 and character = $2 and fantasy_team_id <> $3', [t.league_id, c.slug, t.id])) throw new HttpError(409, 'character_taken');
  await play(db, t.league_id, t, c, kind);
  if (kind === 'computer') await db.query('update owner_keys set revoked_at = now() where fantasy_team_id = $1 and revoked_at is null', [t.id]); // the server runs it now
  return record(db, by, t.season_id, 'league.ai', 'fantasy_teams', t.id, { kind: t.kind, character: t.character }, { kind, character: c.slug });
}

/** A key for the Claude session that runs a seat. Older ones stop working, so there is always one session at most. */
export async function keyForClaude(db: Db, by: Editor, ownerId: string, name: unknown) {
  const a = await maybe(db, `select a.fantasy_team_id id, l.season_id from ai_owners a join leagues l on l.id = a.league_id where a.fantasy_team_id::text = $1 and a.kind = 'claude'`, [ownerId]);
  if (!a) throw new HttpError(404, 'not_found');
  await db.query('update owner_keys set revoked_at = now() where fantasy_team_id = $1 and revoked_at is null', [a.id]);
  const made = await makeKey(db, a.id, name ?? 'Claude');
  await record(db, by, a.season_id, 'league.ai_key', 'fantasy_teams', a.id, {}, { made: true });
  return made;
}

// Memory ----------------------------------------------------------------------------

export interface Memory { at: Date; kind: string; about: string | null; deed?: Deed; data: Record<string, unknown> }
/** What a list of things is worth by the public table, by level alone. A spirit counts as it was at that time, so a deed is judged the same whenever it is looked at.
 *  `got`: they came to the owner who judges, to whom a trait is worth nothing then. */
async function levelsOf(db: Db, seasonId: string) {
  const by = new Map((await many(db, 'select id, level from fighters where season_id = $1', [seasonId])).map(f => [f.id, f.level * WORTH.level])), spirits = await spiritLevels(db, seasonId);
  return (ids: string[], at: Date, got = false) => ids.reduce((n, id) => { const level = spirits(id, at); return n + (by.get(id) ?? (level === null ? WORTH.thing : got ? 0 : level * WORTH.trait)); }, 0);
}

/** Everything that happened to an owner up to now, oldest first. A playoff match between two teams of their own is no memory of anybody. */
export async function memoriesOf(db: Db, ownerId: string, now: Date): Promise<Memory[]> {
  const me = await one(db, 'select t.id, t.league_id, l.season_id from fantasy_teams t join leagues l on l.id = t.league_id where t.id = $1', [ownerId]), value = await levelsOf(db, me.season_id), out: Memory[] = [];
  for (const t of await many(db, `select * from manager_trades where league_id = $1 and offered_at <= $3 and ($2 in (from_id, to_id) or status in ('accepted','undone'))`, [me.league_id, me.id, now])) {
    const answered = t.answered_at && t.answered_at <= now, ran = !answered && t.until && t.until <= now, mine = t.from_id === me.id, data = { trade: t.id, gives: t.gives, gets: t.gets }, g = value(t.gives, t.answered_at ?? t.offered_at, !mine), r = value(t.gets, t.answered_at ?? t.offered_at, mine);
    if (!mine && t.to_id !== me.id) { if (answered) out.push({ at: t.answered_at, kind: 'others_traded', about: null, data: { ...data, from: t.from_id, to: t.to_id } }); continue; }
    const other = mine ? t.to_id : t.from_id, fair = !tooUneven(g, r) && !tooUneven(r, g);
    out.push({ at: t.offered_at, kind: mine ? 'offered' : 'was_offered', about: other, data, ...(!mine && g < r / 2 ? { deed: 'lowball' as const } : {}) });
    if (ran) out.push({ at: t.until, kind: 'ran_out', about: other, data, ...(mine ? { deed: 'unanswered' as const } : {}) });
    if (!answered) continue;
    const kind = t.status === 'undone' ? 'accepted' : t.status;
    out.push({ at: t.answered_at, kind, about: other, data: { ...data, by: kind === 'cancelled' ? t.from_id : t.to_id }, ...(kind === 'accepted' && fair && t.status !== 'undone' ? { deed: 'fair_trade' as const } : kind === 'rejected' && mine && g >= r / MOST_UNEVEN ? { deed: 'refused' as const } : {}) });
  }
  const beaten = new Set<string>();
  for (const s of await many(db, `select s.id, s.kind, s.completed_at, w.week_number week, h.seat = m.seat home, s.home_games_won h, s.away_games_won a, s.winner_team_id = s.home_team_id home_won, o.id other
      from sets s join season_weeks w on w.id = s.week_id join cpu_teams h on h.id = s.home_team_id join cpu_teams v on v.id = s.away_team_id join fantasy_teams m on m.id = $1 and m.seat in (h.seat, v.seat)
      join fantasy_teams o on o.league_id = m.league_id and o.seat = case when h.seat = m.seat then v.seat else h.seat end
      where s.season_id = $2 and s.status = 'complete' and s.kind <> 'exhibition' and h.seat <> v.seat and s.completed_at <= $3 order by s.completed_at, s.id`, [me.id, me.season_id, now])) {
    const won = s.home === s.home_won, key = `${s.other}:${s.week}`, first = !won && !beaten.has(key);
    if (!won) beaten.add(key);
    out.push({ at: s.completed_at, kind: won ? 'won' : 'lost', about: s.other, data: { match: s.id, week: s.week, playoffs: s.kind === 'playoff', score: s.home ? [s.h, s.a] : [s.a, s.h] },
      ...(!won && s.kind === 'playoff' ? { deed: 'knocked_out' as const } : first ? { deed: 'beat' as const } : {}) });
  }
  for (const c of await many(db, `select c.*, w.fantasy_team_id winner from manager_claims c left join manager_claims w on c.status <> 'won' and w.league_id = c.league_id and w.week = c.week and w.get_id = c.get_id and w.status = 'won'
      where c.fantasy_team_id = $1 and c.status not in ('pending', 'cancelled') and c.processed_at <= $2`, [me.id, now])) {
    const took = c.winner && c.winner !== me.id;
    out.push({ at: c.processed_at, kind: c.status === 'won' ? 'claimed' : 'claim_failed', about: took ? c.winner : null, data: { get: c.get_id, drop: c.drop_id }, ...(took ? { deed: 'took_claim' as const } : {}) });
  }
  return out.sort((a, b) => +a.at - +b.at);
}

/** What an owner thinks of the others now: its memories in order, wearing off at the end of every week. */
export function feelingsFrom(memories: Memory[], weekEnds: Date[], forgive: number, now: Date): Map<string, Feeling> {
  const out = new Map<string, Feeling>(), ends = weekEnds.filter(e => e <= now).sort((a, b) => +a - +b);
  const wear = (until: Date) => { while (ends.length && ends[0]! <= until) { ends.shift(); for (const [k, f] of out) out.set(k, faded(f, forgive)); } };
  for (const m of memories) { wear(m.at); if (m.deed && m.about) out.set(m.about, after(out.get(m.about) ?? NEUTRAL, m.deed)); }
  wear(now);
  return out;
}

/** What this week's accepted trades have cost and brought an owner, by the public values. */
async function tradedThisWeek(db: Db, ownerId: string, seasonId: string, now: Date) {
  const value = await levelsOf(db, seasonId), since = (await one(db, 'select max(ends_at) at from season_weeks where season_id = $1 and ends_at <= $2', [seasonId, now])).at ?? new Date(0), sum = { gives: 0, gets: 0 };
  for (const t of await many(db, `select * from manager_trades where status = 'accepted' and $1 in (from_id, to_id) and answered_at > $2 and answered_at <= $3`, [ownerId, since, now])) {
    const [out, back] = t.from_id === ownerId ? [t.gives, t.gets] : [t.gets, t.gives];
    sum.gives += value(out, t.answered_at); sum.gets += value(back, t.answered_at, true);
  }
  return sum;
}
/** Stops an AI owner, computer or Claude, from giving things away, whatever it was told. */
export async function checkFloor(db: Db, ownerIds: string[], from: string, gives: string[], gets: string[], now: Date) {
  for (const { id, season_id } of await many(db, 'select a.fantasy_team_id id, l.season_id from ai_owners a join leagues l on l.id = a.league_id where a.fantasy_team_id = any($1)', [ownerIds])) {
    const value = await levelsOf(db, season_id), [out, in_] = id === from ? [value(gives, now), value(gets, now, true)] : [value(gets, now), value(gives, now, true)];
    if (tooUneven(out, in_, await tradedThisWeek(db, id, season_id, now))) throw new HttpError(409, 'too_uneven');
  }
}

/** Everything a computer's decision needs besides its own view, or undefined for a computer without a character. */
export async function mindOf(db: Db, ownerId: string, now: Date, rand?: () => number): Promise<Mind | undefined> {
  const a = await maybe(db, `select a.character, l.season_id, l.id league from ai_owners a join leagues l on l.id = a.league_id where a.fantasy_team_id = $1`, [ownerId]), character = characterOf(a?.character);
  if (!a || !character) return undefined;
  const ends = (await many(db, 'select ends_at from season_weeks where season_id = $1 and ends_at <= $2', [a.season_id, now])).map(w => w.ends_at as Date);
  // Captain Reef never trades his first three picks.
  const never = character.slug === 'loyalist' ? (await many(db, 'select fighter_id from draft_picks where league_id = $1 and fantasy_team_id = $2 and fighter_id is not null order by pick_number limit 3', [a.league, ownerId])).map(p => p.fighter_id) : [];
  return { character, feelings: feelingsFrom(await memoriesOf(db, ownerId, now), ends, character.forgive, now), rand: rand ?? rng(randomInt(2 ** 31)), never: new Set(never), traded: await tradedThisWeek(db, ownerId, a.season_id, now) };
}

// For a Claude owner --------------------------------------------------------------------

const RECENT = 14 * 86_400_000, LINES = 60;
/** The character and memory that come with a Claude owner's week: two weeks in full, one line for each other owner, and the notebook. */
export async function claudePart(db: Db, ownerId: string, now: Date) {
  const a = await maybe(db, `select character, league_id from ai_owners where fantasy_team_id = $1 and kind = 'claude'`, [ownerId]), c = characterOf(a?.character);
  if (!a || !c) return {};
  const all = await memoriesOf(db, ownerId, now), book = await maybe(db, 'select body, version from ai_notebooks where fantasy_team_id = $1', [ownerId]);
  const count = (about: string, kind: string, own?: boolean) => all.filter(m => m.about === about && m.kind === kind && (own === undefined || (m.data.by === ownerId) === own)).length;
  return { character: { name: c.name, title: c.title, about: c.about }, chat: await chatFor(db, a.league_id), memory: {
    recent: all.filter(m => +now - +m.at <= RECENT).slice(-LINES).map(({ deed: _, ...m }) => m),
    owners: [...new Set(all.flatMap(m => m.about ?? []))].map(o => ({ owner: o, youWon: count(o, 'won'), youLost: count(o, 'lost'), youOffered: count(o, 'offered'), theyAccepted: count(o, 'accepted', false), theyRefused: count(o, 'rejected', false), theyOffered: count(o, 'was_offered'), youAccepted: count(o, 'accepted', true), youRefused: count(o, 'rejected', true) })),
    notebook: { text: book?.body ?? '', version: book?.version ?? 0 } } };
}
/** Older memories of a Claude owner, 100 at a time, newest first. */
export async function memoryPage(db: Db, ownerId: string, about: string | undefined, before: string | undefined, now: Date) {
  if (!await maybe(db, `select 1 from ai_owners where fantasy_team_id = $1 and kind = 'claude'`, [ownerId])) throw new HttpError(404, 'not_found');
  const until = before === undefined ? null : new Date(before);
  if (until && Number.isNaN(+until)) throw new HttpError(400, 'bad_time');
  return (await memoriesOf(db, ownerId, now)).filter(m => (!about || m.about === about) && (!until || m.at < until)).slice(-100).reverse().map(({ deed: _, ...m }) => m);
}
export async function saveNotebook(db: Db, ownerId: string, input: any, now: Date) {
  if (!await maybe(db, `select 1 from ai_owners where fantasy_team_id = $1 and kind = 'claude'`, [ownerId])) throw new HttpError(400, 'no_notebook');
  if (typeof input?.text !== 'string' || input.text.length > 4000 || input.text.includes('\0')) throw new HttpError(400, 'bad_notebook');
  const was = (await maybe(db, 'select version from ai_notebooks where fantasy_team_id = $1 for update', [ownerId]))?.version ?? 0;
  if (input.version !== was) throw new HttpError(409, 'changed_since', `version ${was}`);
  await db.query(`insert into ai_notebooks (fantasy_team_id, body, saved_at) values ($1,$2,$3) on conflict (fantasy_team_id) do update set body = excluded.body, version = ai_notebooks.version + 1, saved_at = excluded.saved_at`, [ownerId, input.text, now]);
}
